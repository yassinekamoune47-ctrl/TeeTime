<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\PublicApiException;
use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Services\LeCercleService;
use App\Services\RegistrationService;
use App\Services\TestDataService;
use App\Services\TournamentDeletionService;
use App\Traits\ApiResponseTrait;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TournamentController extends Controller
{
    use ApiResponseTrait;

    public function search(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());

        return $this->successResponse($this->paginate($request, $this->filteredQuery($request)->legacy())['data'], 'Tournois chargés.');
    }

    public function publicSearch(Request $request): JsonResponse
    {
        $builder = $this->filteredQuery($request)->publicCatalog();

        $page = $this->paginate($request, $builder);

        return $this->successResponse($page['data'], 'Tournois chargés.', 200, ['hasMore' => $page['hasMore']]);
    }

    public function timeZone(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());

        return $this->successResponse(\App\Services\TournamentTimeZone::metadata());
    }

    public function show(Request $request, string $id): JsonResponse
    {
        // Public catalog still recognizes Sanctum bearer authentication when supplied.
        $viewer = $request->user('sanctum');
        $viewer = $viewer?->isActive() ? $viewer : null;
        $query = Tournament::with(['club', 'golfCourse'])->withCount('confirmedRegistrations');
        if ($viewer?->normalizedRole() === \App\Models\User::ROLE_PLAYER) {
            $query->withExists(['activeRegistrations as viewer_is_registered' => fn ($registrations) => $registrations->where('user_id', $viewer->id)]);
        }
        if (! $viewer?->isAdmin()) {
            $query->publicCatalog();
        } else {
            $query->where('competition_private', false)
                ->where(fn ($q) => $q->whereNull('competition_format')->orWhere('status', '!=', Tournament::STATUS_BROUILLON));
        }
        $tournament = $query->find($id);
        throw_unless($tournament, PublicApiException::class, 404, 'Tournoi introuvable.');

        return $this->successResponse($tournament->competition_format
            ? $tournament->competitionDto($viewer, true) : $tournament->toTournamentDto($viewer));
    }

    public function store(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $validated = $request->validate($this->rules(true) + ['testData' => 'sometimes|boolean'], [
            'date.required' => 'Renseignez la date du tournoi.',
            'registrationOpensAt.required' => 'Renseignez la date d’ouverture des inscriptions.',
            'registrationClosesAt.required' => 'Renseignez la date de clôture des inscriptions.',
            'date.date' => 'La date du tournoi est invalide.',
            'date.regex' => 'Indiquez la date et l’heure du tournoi.',
            'registrationOpensAt.date' => 'La date d’ouverture des inscriptions est invalide.',
            'registrationOpensAt.regex' => 'Indiquez la date et l’heure d’ouverture des inscriptions.',
            'registrationClosesAt.date' => 'La date de clôture des inscriptions est invalide.',
            'registrationClosesAt.regex' => 'Indiquez la date et l’heure de clôture des inscriptions.',
        ]);
        unset($validated['testData']);
        $tournament = DB::transaction(function () use ($request, $validated) {
            $tournament = new Tournament($this->attributes($validated));
            $tournament->status = Tournament::STATUS_BROUILLON;
            $tournament->club_id ??= $request->user()->managedClub?->id;
            $tournament->current_participants = 0;
            $tournament->image_url ??= '/section3.png';
            $this->validateConfiguration($tournament, true);
            $now = now();
            if ($tournament->date->lte($now)) {
                throw ValidationException::withMessages(['date' => 'La date du tournoi doit être dans le futur.']);
            }
            if ($tournament->registration_closes_at->lte($now)) {
                throw ValidationException::withMessages(['registrationClosesAt' => 'La date de clôture des inscriptions doit être dans le futur.']);
            }
            $tournament->course_name = $tournament->golfCourse?->name ?? $tournament->course_name;
            if ($request->hasFile('image')) {
                $tournament->image_url = '/storage/'.$request->file('image')->store('tournaments', 'public');
            }
            $tournament->save();
            AuditEvent::record($request->user(), 'tournament.create', $tournament);
            if ($request->boolean('testData')) {
                app(TestDataService::class)->mark($request->user(), 'tournaments', $tournament->id, (object) $tournament->getAttributes());
            }

            return $tournament;
        });

        return $this->successResponse($tournament->toTournamentDto($request->user()), 'Tournoi créé.', 201);
    }

    public function update(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $validated = $request->validate(array_merge(['id' => 'required|integer|min:1'], $this->rules(false)));
        $tournament = DB::transaction(function () use ($request, $validated) {
            // Shared first lock with RegistrationService, including pure capacity/status edits.
            $tournament = Tournament::legacy()->whereKey($validated['id'])->lockForUpdate()->first();
            throw_unless($tournament, PublicApiException::class, 404, 'Tournoi introuvable.');
            $tournament->assertNotArchived();
            $oldStatus = $tournament->status;
            $status = $validated['status'] ?? $oldStatus;
            if ($status !== $oldStatus && ! Tournament::canTransition($oldStatus, $status)) {
                throw ValidationException::withMessages(['status' => 'Ce changement de statut n’est pas autorisé à cette étape du tournoi.']);
            }
            $reopening = $oldStatus === Tournament::STATUS_INSCRIPTIONS_FERMEES
                && $status === Tournament::STATUS_INSCRIPTIONS_OUVERTES;
            // Check the persisted deadline under the same lock used by registration writes.
            if ($reopening && ($reason = $tournament->registrationReopenBlockReason())) {
                throw ValidationException::withMessages(['status' => $reason]);
            }
            $freeze = app(\App\Services\TournamentHandicapFreeze::class);
            if (! $reopening && $tournament->registrationHasClosed()) {
                $freeze->freeze($tournament);
            }
            $tournament->fill($this->attributes($validated));
            if ($reopening && ($reason = $tournament->registrationReopenBlockReason())) {
                throw ValidationException::withMessages(['status' => $reason]);
            }
            $venueChanged = $tournament->isDirty(['club_id', 'golf_course_id']);
            // Validate merged state. Missing legacy dates are not invented or demanded for ordinary edits.
            $publishing = $oldStatus !== $status && in_array($status, [Tournament::STATUS_A_VENIR, Tournament::STATUS_INSCRIPTIONS_OUVERTES], true);
            $this->validateConfiguration($tournament, $publishing, $venueChanged);
            if ($tournament->golf_course_id && ($venueChanged || array_key_exists('courseName', $validated))) {
                $tournament->course_name = $tournament->golfCourse?->name ?? $tournament->course_name;
            }
            if ($tournament->max_participants !== null && $tournament->max_participants < $tournament->confirmedRegistrations()->count()) {
                throw ValidationException::withMessages(['maxParticipants' => 'La capacité ne peut pas être inférieure au nombre d’inscrits confirmés.']);
            }
            if ($request->hasFile('image')) {
                $tournament->image_url = '/storage/'.$request->file('image')->store('tournaments', 'public');
            }
            $changes = array_keys($tournament->getDirty());
            if ($reopening || ($status === Tournament::STATUS_INSCRIPTIONS_OUVERTES
                && $tournament->isDirty('registration_closes_at') && $tournament->registration_closes_at?->isFuture())) {
                $tournament->forceFill(['handicaps_frozen_at' => null]);
            }
            $tournament->save();
            if ($tournament->registrationHasClosed()) {
                $freeze->freeze($tournament);
            }
            if (LeCercleService::enabled() && $oldStatus === Tournament::STATUS_BROUILLON && $publishing) {
                app(LeCercleService::class)->announce('NEW_TOURNAMENT', $tournament->id, $tournament->name);
            }
            $action = match (true) {
                $reopening => 'tournament.reopen_registrations',
                $status !== $oldStatus && $status === Tournament::STATUS_ARCHIVE => 'tournament.archive',
                default => 'tournament.update',
            };
            AuditEvent::record($request->user(), $action, $tournament, [
                'fields' => $changes, 'fromStatus' => $oldStatus, 'toStatus' => $status,
            ]);

            return $tournament;
        }, 3);

        return $this->successResponse($tournament->toTournamentDto($request->user()), 'Tournoi mis à jour.');
    }

    public function deletionPreview(Request $request, int $id, TournamentDeletionService $deletion): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $tournament = Tournament::legacy()->findOrFail($id);
        return $this->successResponse($deletion->preview($request->user(), $tournament));
    }

    public function deletionRegistration(Request $request, int $id, int $registration): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $tournament = Tournament::legacy()->findOrFail($id);
        $row = $tournament->registrations()->with(['user', 'guest'])->findOrFail($registration);
        $data = $row->toParticipantDto() + [
            'tournamentId' => $id, 'tournamentName' => $tournament->name,
            'userId' => $row->user_id, 'guestId' => $row->guest_id, 'origin' => $row->origin,
            'createdAt' => $row->created_at?->toISOString(), 'cancelledAt' => $row->cancelled_at?->toISOString(),
            'cancelledBy' => $row->cancelled_by,
            'reviewToken' => $this->registrationReviewToken($request, $row),
        ];

        return $this->successResponse($data);
    }

    public function confirmDeletionRegistrationTest(Request $request, int $id, int $registration, TestDataService $tests): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate(['confirmedTest' => 'required|accepted', 'reviewToken' => 'required|string|size:64']);
        $this->markReviewedRegistrations($request, $id, $tests, [$registration => $data['reviewToken']]);

        return $this->successResponse(null, 'Inscription confirmée TEST. Aucune suppression effectuée.');
    }

    public function confirmDeletionRegistrationsTest(Request $request, int $id, TestDataService $tests): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate([
            'confirmedTest' => 'required|accepted',
            'registrations' => 'required|array|list|min:1|max:50',
            'registrations.*' => 'required|array:id,reviewToken',
            'registrations.*.id' => 'required|integer|min:1|distinct',
            'registrations.*.reviewToken' => 'required|string|size:64',
        ]);
        $reviews = array_column($data['registrations'], 'reviewToken', 'id');
        $this->markReviewedRegistrations($request, $id, $tests, $reviews);

        return $this->successResponse(['marked' => count($reviews)], 'Inscriptions confirmées TEST. Aucune suppression effectuée.');
    }

    private function markReviewedRegistrations(Request $request, int $id, TestDataService $tests, array $reviews): void
    {
        DB::transaction(function () use ($request, $id, $tests, $reviews) {
            $tournament = Tournament::legacy()->whereKey($id)->lockForUpdate()->firstOrFail();
            $rows = $tournament->registrations()->whereKey(array_keys($reviews))->orderBy('id')->lockForUpdate()->get();
            throw_unless($rows->count() === count($reviews), PublicApiException::class, 404, 'Une inscription sélectionnée ne fait pas partie de ce tournoi.');
            foreach ($rows as $row) {
                throw_unless(hash_equals($this->registrationReviewToken($request, $row), $reviews[$row->id]), PublicApiException::class, 409,
                    'L’inscription #'.$row->id.' a changé. Consultez à nouveau ses détails.');
                $tests->mark($request->user(), 'registrations', $row->id, (object) $row->getAttributes());
            }
        }, 3);
    }

    private function registrationReviewToken(Request $request, TournamentRegistration $row): string
    {
        return hash_hmac('sha256', serialize([$request->user()->id, $row->getAttributes()]), config('app.key'));
    }

    public function destroy(Request $request, int $id, TournamentDeletionService $deletion): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        abort_unless(Tournament::legacy()->whereKey($id)->exists(), 404);
        $data = $request->validate(['confirmed' => 'required|accepted', 'token' => 'required|string|size:64']);
        $deletion->delete($request->user(), $id, false, $data['token']);

        return $this->successResponse(null, 'Tournoi supprimé.');
    }

    private function filteredQuery(Request $request): Builder
    {
        $request->validate([
            'page' => 'sometimes|integer|min:0|max:100000',
            'size' => 'sometimes|integer|min:1|max:100',
            'q' => 'nullable|string|max:200',
            'status' => ['nullable', Rule::in(Tournament::statuses())],
            'location' => 'nullable|string|max:255',
            'date' => 'nullable|date',
            'view' => 'nullable|in:upcoming,open,live,finished',
            'clubId' => 'nullable|integer|exists:clubs,id',
            'format' => ['nullable', Rule::in(Tournament::COMPETITION_FORMATS)],
        ]);
        $builder = Tournament::with(['club', 'golfCourse'])->withCount('confirmedRegistrations')->orderBy('date')->orderBy('id');
        $builder->withCount(['competitionEntries as confirmed_competition_entries_count' => fn ($query) => $query->where('status', 'CONFIRMED')]);
        if ($request->filled('clubId')) {
            $builder->where('club_id', $request->input('clubId'));
        }
        if ($request->filled('format')) {
            $builder->where('competition_format', $request->input('format'));
        }
        if ($request->filled('q')) {
            $q = $request->input('q');
            $builder->where(fn ($query) => $query->where('name', 'like', "%{$q}%")->orWhere('description', 'like', "%{$q}%"));
        }
        foreach (['status', 'location'] as $field) {
            if ($request->filled($field)) {
                $field === 'status'
                    ? $builder->where($field, $request->input($field))
                    : $builder->where($field, 'like', '%'.$request->input($field).'%');
            }
        }
        if ($request->filled('date')) {
            $day = Carbon::parse($request->input('date'), 'Africa/Casablanca')->startOfDay();
            $builder->where('date', '>=', $day->copy()->utc())->where('date', '<', $day->copy()->addDay()->utc());
        }
        $builder->catalogView($request->input('view'));

        return $builder;
    }

    private function paginate(Request $request, Builder $builder): array
    {
        $size = (int) $request->input('size', 10);
        $viewer = $request->user('sanctum');
        $viewer = $viewer?->isActive() ? $viewer : null;
        if ($viewer?->normalizedRole() === \App\Models\User::ROLE_PLAYER) {
            $builder->withExists(['activeRegistrations as viewer_is_registered' => fn ($registrations) => $registrations->where('user_id', $viewer->id)]);
            $builder->withAggregate(['competitionEntries as viewer_competition_entry_status' => fn ($entries) => $entries
                ->notCancelled()->where('user_id', $viewer->id)], 'status');
        }

        $tournaments = $builder->skip((int) $request->input('page', 0) * $size)->take($size + 1)->get();

        return [
            'data' => $tournaments->take($size)->map(fn (Tournament $tournament) => $tournament->competition_format
                ? $tournament->competitionDto($viewer) : $tournament->toTournamentDto($viewer))->all(),
            'hasMore' => $tournaments->count() > $size,
        ];
    }

    private function rules(bool $create): array
    {
        $required = $create ? 'required' : 'sometimes|required';
        // Explicit time is mandatory; absent offsets are interpreted in the application timezone.
        $datetime = ['date', 'regex:/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?$/D'];
        $rules = [
            'name' => $required.'|string|max:255',
            'description' => 'sometimes|nullable|string|max:20000',
            'date' => array_merge(explode('|', $required), $datetime),
            'courseName' => ['sometimes', 'required', 'string', 'max:2000'],
            'clubId' => ['sometimes', 'required', 'integer', 'exists:clubs,id'],
            'courseId' => ['sometimes', 'required', 'integer', 'exists:golf_courses,id'],
            'registrationOpensAt' => array_merge(explode('|', $required), $datetime),
            'registrationClosesAt' => array_merge(explode('|', $required), $datetime),
            'location' => $required.'|string|max:255',
            'imageUrl' => 'sometimes|nullable|string|max:2048',
            'image' => 'sometimes|nullable|image|max:5120',
            'entryFee' => $required.'|numeric|min:0|max:99999999.99',
            'maxParticipants' => 'sometimes|nullable|integer|min:1|max:1000000',
        ];
        if (! $create) {
            $rules['status'] = ['sometimes', 'required', Rule::in(Tournament::statuses())];
        }

        return $rules;
    }

    private function attributes(array $validated): array
    {
        $map = ['clubId' => 'club_id', 'courseId' => 'golf_course_id', 'courseName' => 'course_name', 'registrationOpensAt' => 'registration_opens_at', 'registrationClosesAt' => 'registration_closes_at', 'entryFee' => 'entry_fee', 'maxParticipants' => 'max_participants', 'imageUrl' => 'image_url'];
        unset($validated['id'], $validated['image']);
        $attributes = [];
        foreach ($validated as $key => $value) {
            $column = $map[$key] ?? $key;
            $attributes[$column] = in_array($column, ['date', 'registration_opens_at', 'registration_closes_at'], true)
                ? Carbon::parse($value)->setTimezone(config('app.timezone')) : $value;
        }

        return $attributes;
    }

    private function validateConfiguration(Tournament $tournament, bool $required, bool $venueChanged = false): void
    {
        $opens = $tournament->registration_opens_at;
        $closes = $tournament->registration_closes_at;
        if ($opens && $closes && $opens->gte($closes)) {
            throw ValidationException::withMessages(['registrationClosesAt' => 'La fermeture doit être postérieure à l’ouverture.']);
        }
        if ($closes && $tournament->date && $closes->gt($tournament->date)) {
            throw ValidationException::withMessages(['registrationClosesAt' => 'La fermeture doit précéder ou coïncider avec le tournoi.']);
        }
        $issues = $tournament->configurationIssues();
        if ($required && $issues) {
            // Keep the legacy validation key for clients still sending a text course.
            if (isset($issues['courseId']) && ! $tournament->golf_course_id) {
                $issues['courseName'] = $issues['courseId'];
            }
            throw ValidationException::withMessages($issues);
        }
        if ($venueChanged && ($venueIssues = array_intersect_key($issues, array_flip(['clubId', 'courseId'])))) {
            throw ValidationException::withMessages($venueIssues);
        }
    }
}
