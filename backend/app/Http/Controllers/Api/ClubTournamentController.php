<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Tournament;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ClubTournamentController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    public function index(Request $request): JsonResponse
    {
        $club = $this->managerClub($request->user());
        abort_unless($club, 403);
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:200'],
            'status' => ['nullable', Rule::in(Tournament::statuses())],
            'page' => ['nullable', 'integer', 'min:1'],
            'perPage' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $query = Tournament::legacy()->with('golfCourse')->withCount('confirmedRegistrations')->where('club_id', $club->id);
        if ($filters['status'] ?? null) $query->where('status', $filters['status']);
        if ($search = trim((string) ($filters['search'] ?? ''))) $query->where(fn ($q) => $q->where('name', 'like', "%{$search}%")->orWhere('description', 'like', "%{$search}%"));
        $page = $query->orderByDesc('date')->paginate($filters['perPage'] ?? 15);

        return $this->successResponse($page->getCollection()->map(fn (Tournament $tournament) => $tournament->toTournamentDto($request->user()))->all(), extra: [
            'pagination' => ['currentPage' => $page->currentPage(), 'perPage' => $page->perPage(), 'total' => $page->total(), 'lastPage' => $page->lastPage()],
        ]);
    }

    public function timeZone(Request $request): JsonResponse
    {
        abort_unless($this->managerClub($request->user()), 403);
        return $this->successResponse(\App\Services\TournamentTimeZone::metadata());
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($club, 403);
        $rules = $this->rules(true);
        $rules['clubId'] = ['prohibited'];
        $rules['testData'] = ['prohibited'];
        $validated = $request->validate($rules);
        $this->assertCourseInClub((int) $validated['courseId'], (int) $club->id);

        $tournament = DB::transaction(function () use ($request, $user, $club, $validated) {
            $tournament = new Tournament($this->attributes($validated));
            $tournament->club_id = $club->id;
            $tournament->status = Tournament::STATUS_BROUILLON;
            $tournament->current_participants = 0;
            $tournament->image_url ??= '/section3.png';
            $this->validateConfiguration($tournament, true);
            $tournament->course_name = $tournament->golfCourse?->name ?? $tournament->course_name;
            if ($request->hasFile('image')) $tournament->image_url = '/storage/'.$request->file('image')->store('tournaments', 'public');
            $tournament->save();
            AuditEvent::record($user, 'club_tournament.create', $tournament, ['clubId' => (string) $club->id]);
            return $tournament;
        }, 3);

        return $this->successResponse($tournament->toTournamentDto($user), 'Tournoi créé en brouillon.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($club, 403);
        $rules = $this->rules(false);
        unset($rules['clubId'], $rules['status']);
        $rules['clubId'] = ['prohibited'];
        $rules['status'] = ['prohibited'];
        $validated = $request->validate($rules);
        $tournament = DB::transaction(function () use ($request, $user, $club, $id, $validated) {
            $tournament = Tournament::legacy()->where('club_id', $club->id)->whereKey($id)->lockForUpdate()->firstOrFail();
            $tournament->assertNotArchived();
            if (isset($validated['courseId'])) $this->assertCourseInClub((int) $validated['courseId'], (int) $club->id);
            $tournament->fill($this->attributes($validated));
            $this->validateConfiguration($tournament, false, $tournament->isDirty(['club_id', 'golf_course_id']));
            if ($tournament->isDirty(['golf_course_id', 'course_name'])) $tournament->course_name = $tournament->golfCourse?->name ?? $tournament->course_name;
            if ($request->hasFile('image')) $tournament->image_url = '/storage/'.$request->file('image')->store('tournaments', 'public');
            $fields = array_keys($tournament->getDirty());
            $tournament->save();
            AuditEvent::record($user, 'club_tournament.update', $tournament, ['clubId' => (string) $club->id, 'fields' => $fields]);
            return $tournament->fresh()->load('golfCourse');
        }, 3);

        return $this->successResponse($tournament->toTournamentDto($user), 'Tournoi mis à jour.');
    }

    private function managerClub(?User $user): ?\App\Models\Club
    {
        return $this->clubs->managedClub($user);
    }

    private function assertCourseInClub(int $courseId, int $clubId): void
    {
        $course = $this->clubs->assertCourseAccessible(request()->user(), $courseId);
        abort_unless((int) $course->club_id === $clubId && $course->is_active, 422, 'Le parcours doit appartenir à votre club et être actif.');
    }

    private function rules(bool $create): array
    {
        $required = $create ? 'required' : 'sometimes|required';
        $datetime = ['date', 'regex:/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?(?:Z|[+-]\d{2}:\d{2})?$/D'];

        return [
            'name' => [$required, 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string', 'max:20000'],
            'date' => [...explode('|', $required), ...$datetime],
            'courseId' => [$required, 'integer', 'exists:golf_courses,id'],
            'registrationOpensAt' => [...explode('|', $required), ...$datetime],
            'registrationClosesAt' => [...explode('|', $required), ...$datetime],
            'location' => [$required, 'string', 'max:255'],
            'imageUrl' => ['sometimes', 'nullable', 'string', 'max:2048'],
            'image' => ['sometimes', 'nullable', 'image', 'max:5120'],
            'entryFee' => [$required, 'numeric', 'min:0', 'max:99999999.99'],
            'maxParticipants' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:1000000'],
        ];
    }

    private function attributes(array $validated): array
    {
        unset($validated['id'], $validated['image']);
        $map = ['courseId' => 'golf_course_id', 'registrationOpensAt' => 'registration_opens_at', 'registrationClosesAt' => 'registration_closes_at', 'entryFee' => 'entry_fee', 'maxParticipants' => 'max_participants', 'imageUrl' => 'image_url'];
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
        if ($tournament->registration_opens_at && $tournament->registration_closes_at && $tournament->registration_opens_at->gte($tournament->registration_closes_at)) {
            throw ValidationException::withMessages(['registrationClosesAt' => 'La fermeture doit être postérieure à l’ouverture.']);
        }
        if ($tournament->registration_closes_at && $tournament->date && $tournament->registration_closes_at->gt($tournament->date)) {
            throw ValidationException::withMessages(['registrationClosesAt' => 'La fermeture doit précéder ou coïncider avec le tournoi.']);
        }
        $issues = $tournament->configurationIssues();
        if ($required && $issues) throw ValidationException::withMessages($issues);
        if ($venueChanged && ($venueIssues = array_intersect_key($issues, array_flip(['clubId', 'courseId'])))) throw ValidationException::withMessages($venueIssues);
    }
}
