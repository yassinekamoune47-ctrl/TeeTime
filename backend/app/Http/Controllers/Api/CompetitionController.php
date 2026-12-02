<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\PublicApiException;
use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\CompetitionEntry;
use App\Models\GolfCourse;
use App\Models\Notification;
use App\Models\Tournament;
use App\Models\User;
use App\Services\LeCercleService;
use App\Services\RegistrationService;
use App\Services\TournamentDeletionService;
use App\Traits\ApiResponseTrait;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CompetitionController extends Controller
{
    use ApiResponseTrait;

    private const ZONE = 'Africa/Casablanca';

    public function adminIndex(Request $request)
    {
        $this->admin($request);
        $events = Tournament::whereNotNull('competition_format')->with('club')
            ->withCount(['competitionEntries as confirmed_competition_entries_count' => fn ($q) => $q->where('status', 'CONFIRMED')])
            ->latest('date')->paginate(25)->through(fn (Tournament $event) => $event->competitionDto());
        $zone = new \DateTimeZone(self::ZONE);
        $until = now()->addYears(10)->getTimestamp();

        return $this->successResponse([
            'events' => $events,
            'clubs' => Club::where('status', 'ACTIVE')->orderBy('name')->get(['id', 'name']),
            'courses' => GolfCourse::where('is_active', true)->orderBy('name')->get(['id', 'club_id', 'name', 'number_of_holes']),
            'timeZone' => [
                'until' => $until * 1000,
                'transitions' => array_map(fn ($change) => [$change['ts'] * 1000, $change['offset'] * 1000], $zone->getTransitions(0, $until)),
            ],
        ]);
    }

    public function adminShow(Request $request, int $id)
    {
        $this->admin($request);
        $event = $this->event($id);

        return $this->successResponse($this->adminDto($event));
    }

    public function save(Request $request, ?int $id = null)
    {
        $this->admin($request);
        $time = ['required', 'date_format:Y-m-d\TH:i'];
        $data = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'required|string|max:15000',
            'clubId' => 'required|integer|exists:clubs,id',
            'courseId' => 'required|integer|exists:golf_courses,id',
            'date' => $time,
            'endsAt' => $time,
            'opensAt' => $time,
            'closesAt' => $time,
            'fee' => 'required|numeric|min:0|max:99999999.99|decimal:0,2',
            'capacity' => 'required|integer|min:1|max:1000',
            'format' => ['required', Rule::in(Tournament::COMPETITION_FORMATS)],
            'private' => 'required|boolean',
            'invite' => 'nullable|string|min:12|max:64',
            'approval' => 'required|boolean',
            'waitlist' => 'required|boolean',
            'conditions' => 'required|string|max:12000',
            'categories' => 'required|array|min:1|max:20',
            'categories.*' => 'required|array:name,min,max',
            'categories.*.name' => 'required|string|max:80|distinct:ignore_case',
            'categories.*.min' => 'required|numeric|decimal:0,1|between:-54,54',
            'categories.*.max' => 'required|numeric|decimal:0,1|between:-54,54',
            'official' => 'required|boolean',
            'source' => 'nullable|required_if:official,1,true|url:https|max:255',
            'image' => 'nullable|image|max:5120',
            'testData' => $id ? 'prohibited' : 'sometimes|boolean',
        ], [
            'date.required' => 'Renseignez la date du tournoi.',
            'endsAt.required' => 'Renseignez la date de fin du tournoi.',
            'opensAt.required' => 'Renseignez la date d’ouverture des inscriptions.',
            'closesAt.required' => 'Renseignez la date de clôture des inscriptions.',
            '*.date_format' => 'Indiquez une date et une heure valides.',
        ]);
        $start = $this->local($data['date']);
        $end = $this->local($data['endsAt'], 'endsAt');
        $opens = $this->local($data['opensAt'], 'opensAt');
        $closes = $this->local($data['closesAt'], 'closesAt');
        if ($id === null) {
            $now = now();
            $this->require($start->gt($now), 'date', 'La date du tournoi doit être dans le futur.');
            $this->require($closes->gt($now), 'closesAt', 'La date de clôture des inscriptions doit être dans le futur.');
        }
        $this->require($opens->lt($closes), 'closesAt', 'La clôture doit être postérieure à l’ouverture.');
        $this->require($closes->lte($start), 'closesAt', 'La clôture doit précéder ou coïncider avec le début du tournoi.');
        $this->require($start->lt($end), 'endsAt', 'La fin doit être postérieure au début du tournoi.');
        $categories = array_map(fn ($range) => ['name' => trim($range['name']), 'min' => (float) $range['min'], 'max' => (float) $range['max']], $data['categories']);
        usort($categories, fn ($a, $b) => $a['min'] <=> $b['min']);
        $previous = null;
        foreach ($categories as $category) {
            $this->require($category['min'] <= $category['max'] && ($previous === null || $previous < $category['min']),
                'categories', 'Les catégories de handicap doivent avoir des bornes valides et distinctes.');
            $previous = $category['max'];
        }
        $this->require(! $request->boolean('official') || ! empty($data['source']), 'source', 'Une source officielle HTTPS est requise.');

        $event = DB::transaction(function () use ($request, $id, $data, $categories, $start, $end, $opens, $closes) {
            $event = $id ? $this->event($id, true) : new Tournament(['status' => Tournament::STATUS_BROUILLON, 'competition_state' => 'DRAFT']);
            $event->assertNotArchived();
            $club = Club::where('status', 'ACTIVE')->findOrFail($data['clubId']);
            $course = GolfCourse::where('club_id', $club->id)->where('is_active', true)->find($data['courseId']);
            $this->require($course !== null, 'courseId', 'Sélectionnez un parcours actif de ce club.');
            $this->require(in_array($event->competition_state, ['DRAFT', 'PUBLISHED', 'SUSPENDED'], true)
                && ($event->status !== Tournament::STATUS_EN_DIRECT), 'status', 'Ce tournoi ne peut plus être modifié.');
            if ($event->exists && ($event->competitionEntries()->exists() || $event->competition_groups)) {
                $this->require($event->golf_course_id == $course->id && $event->date->eq($start) && $event->ends_at->eq($end)
                    && $event->competition_format === $data['format']
                    && $event->competition_private === $request->boolean('private')
                    && $event->competition_rules['categories'] == $categories, 'configuration',
                    'Le parcours, les dates de jeu, le format, la visibilité et les catégories sont verrouillés après une inscription ou la création d’un groupe.');
            }
            if ($event->exists) {
                $this->require($data['capacity'] >= $event->competitionEntries()->where('status', 'CONFIRMED')->count(),
                    'capacity', 'La capacité est inférieure au nombre de places confirmées.');
                if ($event->competitionEntries()->exists()) {
                    $this->require((float) $event->entry_fee === (float) $data['fee']
                        && $event->competition_rules['conditions'] === $data['conditions']
                        && $event->competition_rules['approval'] === $request->boolean('approval'),
                        'conditions', 'Le tarif, les conditions et le mode de validation sont verrouillés après la première inscription.');
                }
                $this->require($request->boolean('waitlist') || ! $event->competitionEntries()->where('status', 'WAITLISTED')->exists(),
                    'waitlist', 'Traitez les inscriptions en attente avant de désactiver la liste.');
            }
            $inviteHash = $event->competition_invitation_hash;
            if (! empty($data['invite'])) {
                $inviteHash = Hash::make($data['invite']);
            }
            $this->require(! $request->boolean('private') || $inviteHash !== null, 'invite', 'Définissez un code d’accès pour ce tournoi privé.');
            $event->fill([
                'name' => $data['name'], 'description' => $data['description'], 'club_id' => $club->id,
                'golf_course_id' => $course->id, 'course_name' => $course->name, 'location' => $club->city,
                'date' => $start, 'ends_at' => $end, 'registration_opens_at' => $opens, 'registration_closes_at' => $closes,
                'entry_fee' => $data['fee'], 'max_participants' => $data['capacity'], 'competition_format' => $data['format'],
                'competition_private' => $request->boolean('private'),
                'competition_invitation_hash' => $request->boolean('private') ? $inviteHash : null,
                'competition_rules' => [
                    'approval' => $request->boolean('approval'), 'waitlist' => $request->boolean('waitlist'),
                    'conditions' => $data['conditions'], 'categories' => $categories,
                    'official' => $request->boolean('official'), 'source' => $data['source'] ?? null,
                ],
            ]);
            if ($request->hasFile('image')) {
                $event->image_url = '/storage/'.$request->file('image')->store('tournaments', 'public');
            }
            $event->save();
            AuditEvent::record($request->user(), $id ? 'competition.update' : 'competition.create', $event);
            if (! $id && $request->boolean('testData')) {
                app(\App\Services\TestDataService::class)->mark($request->user(), 'tournaments', $event->id, (object) $event->getAttributes());
            }
            $this->promoteWaiting($event, $request->user());

            return $event;
        }, 3);

        return $this->successResponse($this->adminDto($event), statusCode: $id ? 200 : 201);
    }

    public function deletionPreview(Request $request, int $id, TournamentDeletionService $deletion)
    {
        $this->admin($request);
        return $this->successResponse($deletion->preview($request->user(), $this->event($id)));
    }

    public function destroy(Request $request, int $id, TournamentDeletionService $deletion)
    {
        $this->admin($request);

        $this->event($id);
        $data = $request->validate(['confirmed' => 'required|accepted', 'token' => 'required|string|size:64']);
        $deletion->delete($request->user(), $id, true, $data['token']);

        return $this->successResponse(null, 'Tournoi supprimé.');
    }

    public function lifecycle(Request $request, int $id)
    {
        $this->admin($request);
        $action = $request->validate(['action' => 'required|in:publish,suspend,resume,cancel,start,finish,results,archive'])['action'];
        $event = DB::transaction(function () use ($request, $id, $action) {
            $event = $this->event($id, true);
            $event->assertNotArchived();
            $state = $event->competition_state;
            $status = $event->status;
            $registering = $status === Tournament::STATUS_INSCRIPTIONS_OUVERTES;
            $allowed = match ($action) {
                'publish' => $state === 'DRAFT' && now()->lt($event->date) && $event->competitionVenueAvailable(),
                'suspend' => $state === 'PUBLISHED' && ($registering || $status === Tournament::STATUS_EN_DIRECT),
                'resume' => $state === 'SUSPENDED',
                'archive' => $status !== Tournament::STATUS_ARCHIVE,
                'cancel' => in_array($state, ['PUBLISHED', 'SUSPENDED'], true) && ($registering || $status === Tournament::STATUS_EN_DIRECT),
                'start' => $state === 'PUBLISHED' && $registering && now()->gte($event->date),
                'finish' => $state === 'PUBLISHED' && $status === Tournament::STATUS_EN_DIRECT,
                'results' => $state === 'PUBLISHED' && $status === Tournament::STATUS_TERMINE && ! empty($event->competition_results),
            };
            $this->require((bool) $allowed, 'action', 'Cette action est indisponible à cette étape du tournoi.');
            [$state, $status] = match ($action) {
                'publish' => ['PUBLISHED', Tournament::STATUS_INSCRIPTIONS_OUVERTES],
                'suspend' => ['SUSPENDED', $status],
                'resume' => ['PUBLISHED', $status],
                'archive' => ['ARCHIVED', Tournament::STATUS_ARCHIVE],
                'cancel' => ['CANCELLED', Tournament::STATUS_ARCHIVE],
                'start' => [$state, Tournament::STATUS_EN_DIRECT],
                'finish' => [$state, Tournament::STATUS_TERMINE],
                'results' => [$state, Tournament::STATUS_RESULTATS_PUBLIES],
            };
            $event->update(['competition_state' => $state, 'status' => $status]);
            if ($action === 'publish' && ! $event->competition_private) {
                app(LeCercleService::class)->announce('NEW_TOURNAMENT', $event->id, $event->name);
            }
            if ($action === 'cancel') {
                $event->competitionEntries()->whereIn('status', ['CONFIRMED', 'PENDING', 'WAITLISTED'])
                    ->eachById(fn ($entry) => $this->entryStatus($event, $entry, 'CANCELLED'));
            }
            if ($action === 'resume') {
                $this->promoteWaiting($event, $request->user());
            }
            AuditEvent::record($request->user(), 'competition.'.$action, $event);

            return $event;
        }, 3);

        return $this->successResponse($this->adminDto($event));
    }

    public function access(Request $request, int $id)
    {
        RegistrationService::assertPlayer($request->user());
        $code = $request->validate(['code' => 'nullable|string|max:64'])['code'] ?? null;
        $event = $this->event($id);
        $this->assertAccess($event, $request->user(), $code);

        return $this->successResponse($event->competitionDto($request->user(), true));
    }

    public function register(Request $request, int $id)
    {
        RegistrationService::assertPlayer($request->user());
        $data = $request->validate([
            'code' => 'nullable|string|max:64',
            'handicap' => 'required|numeric|decimal:0,1|between:-54,54',
            'acceptConditions' => 'accepted',
        ]);
        $entry = DB::transaction(function () use ($request, $id, $data) {
            $event = $this->event($id, true);
            $user = $request->user();
            $this->assertAccess($event, $user, $data['code'] ?? null);
            $this->require($event->competitionWindowOpen(), 'registration', 'Les inscriptions sont fermées.');
            $this->require($event->competitionVenueAvailable(), 'registration', 'Le parcours du tournoi est indisponible.');
            $this->require(! $event->competitionEntries()->where('user_id', $user->id)->exists(), 'registration', 'Une inscription existe déjà pour ce joueur.');
            $category = collect($event->competition_rules['categories'])->first(fn ($range) => $data['handicap'] >= $range['min'] && $data['handicap'] <= $range['max']);
            $this->require($category !== null, 'handicap', 'Votre handicap ne correspond à aucune catégorie de ce tournoi.');
            $full = $event->competitionEntries()->where('status', 'CONFIRMED')->count() >= $event->max_participants;
            $this->require(! $full || $event->competition_rules['waitlist'], 'registration', 'Le tournoi est complet.');
            $status = $full ? 'WAITLISTED' : ($event->competition_rules['approval'] ? 'PENDING' : 'CONFIRMED');
            $entry = $event->competitionEntries()->create([
                'user_id' => $user->id, 'reference' => (string) Str::ulid(), 'status' => $status,
                'handicap' => $data['handicap'], 'category' => $category['name'],
            ]);
            $this->notify($event, $entry);
            $event->markRegistrationHistory();
            AuditEvent::record($user, 'competition.register', $entry, ['status' => $status, 'tournamentId' => (string) $event->id]);
            app(\App\Services\TestDataService::class)->inheritRegistrationMarker($user, $event, $user, $entry);

            return $entry->load(['user', 'tournament']);
        }, 3);

        return $this->successResponse($entry->toEntryDto(), statusCode: 201);
    }

    public function mine(Request $request)
    {
        RegistrationService::assertPlayer($request->user());

        return $this->successResponse(CompetitionEntry::with(['user', 'tournament'])->where('user_id', $request->user()->id)
            ->latest('id')->paginate(25)->through(fn ($entry) => $entry->toEntryDto()));
    }

    public function decide(Request $request, int $id, int $entry)
    {
        $this->admin($request);
        $status = $request->validate(['status' => 'required|in:CONFIRMED,REJECTED,WAITLISTED'])['status'];

        return $this->changeEntryStatus($request, $id, $entry, $status);
    }

    public function cancelEntry(Request $request, int $id, int $entry)
    {
        $this->admin($request);

        return $this->changeEntryStatus($request, $id, $entry, 'CANCELLED');
    }

    private function changeEntryStatus(Request $request, int $id, int $entry, string $status)
    {
        $event = DB::transaction(function () use ($request, $id, $entry, $status) {
            $event = $this->event($id, true);
            $event->assertNotArchived();
            $row = $event->competitionEntries()->findOrFail($entry);
            $this->require(in_array($event->competition_state, ['PUBLISHED', 'SUSPENDED'], true)
                && now()->lt($event->date) && $event->status === Tournament::STATUS_INSCRIPTIONS_OUVERTES, 'status', 'Les décisions sont closes.');
            $this->require(in_array($row->status, ['PENDING', 'WAITLISTED', 'CONFIRMED'], true), 'status', 'Cette inscription est définitive.');
            if ($row->status === $status) {
                return $event;
            }
            $this->require($status !== 'WAITLISTED' || $event->competition_rules['waitlist'], 'status', 'La liste d’attente est désactivée.');
            if ($status === 'CONFIRMED') {
                $this->require($event->competitionEntries()->where('status', 'CONFIRMED')->count() < $event->max_participants,
                    'status', 'Le tournoi est complet.');
            }
            $wasConfirmed = $row->status === 'CONFIRMED';
            if ($wasConfirmed) {
                $assigned = collect($event->competition_groups ?? [])->contains(fn ($group) => in_array($entry, $group['entryIds'], true));
                $this->require(! $assigned, 'status', 'Retirez le joueur de ses groupes avant de changer son statut.');
            }
            $this->entryStatus($event, $row, $status);
            AuditEvent::record($request->user(), 'competition.decision', $row, ['status' => $status]);
            if ($wasConfirmed && in_array($status, ['REJECTED', 'CANCELLED'], true)) {
                $this->promoteWaiting($event, $request->user());
            }

            return $event;
        }, 3);

        return $this->successResponse($this->adminDto($event));
    }

    public function groups(Request $request, int $id)
    {
        $this->admin($request);
        $groups = $request->validate([
            'groups' => 'present|array|max:500',
            'groups.*' => 'required|array:round,time,hole,entryIds',
            'groups.*.round' => 'required|integer|min:1|max:20',
            'groups.*.time' => 'required|date_format:Y-m-d\TH:i',
            'groups.*.hole' => 'required|integer|min:1|max:36',
            'groups.*.entryIds' => 'required|array|min:1|max:8',
            'groups.*.entryIds.*' => 'required|integer|min:1',
        ])['groups'];

        return DB::transaction(function () use ($request, $id, $groups) {
            $event = $this->event($id, true);
            $event->assertNotArchived();
            $this->require(in_array($event->competition_state, ['DRAFT', 'PUBLISHED', 'SUSPENDED'], true)
                && ! in_array($event->status, [Tournament::STATUS_TERMINE, Tournament::STATUS_RESULTATS_PUBLIES], true),
                'groups', 'Le planning est clôturé.');
            $holes = GolfCourse::findOrFail($event->golf_course_id)->number_of_holes;
            $confirmed = $this->confirmed($event);
            $starts = $assigned = $schedule = [];
            foreach ($groups as $group) {
                $time = $this->local($group['time']);
                $this->require($time->gte($event->date) && $time->lt($event->ends_at) && $group['hole'] <= $holes,
                    'groups', 'Chaque départ doit respecter les horaires et les trous du parcours.');
                $startKey = $time->timestamp.':'.$group['hole'];
                $this->require(! isset($starts[$startKey]), 'groups', 'Deux groupes partagent la même heure et le même trou.');
                $starts[$startKey] = true;
                $entries = array_map('intval', $group['entryIds']);
                foreach ($entries as $entryId) {
                    $key = $group['round'].':'.$entryId;
                    $this->require($confirmed->has($entryId) && ! isset($assigned[$key]), 'groups', 'Seuls les inscrits confirmés peuvent jouer, une fois par tour.');
                    $assigned[$key] = true;
                }
                $this->require($event->competition_format !== 'MATCH_PLAY' || in_array(count($entries), [2, 4], true),
                    'groups', 'Un groupe de Match Play réunit deux adversaires ou deux équipes de deux.');
                $schedule[] = [
                    'round' => (int) $group['round'], 'time' => $time->toISOString(),
                    'hole' => (int) $group['hole'], 'entryIds' => $entries, 'size' => count($entries),
                ];
            }
            $event->update(['competition_groups' => $schedule]);
            AuditEvent::record($request->user(), 'competition.groups', $event);

            return $this->successResponse($this->adminDto($event));
        }, 3);
    }

    public function results(Request $request, int $id)
    {
        $this->admin($request);
        $rows = $request->validate([
            'results' => 'present|array|max:1000',
            'results.*' => 'required|array:rank,score,entryIds',
            'results.*.rank' => 'required|integer|min:1|max:1000',
            'results.*.score' => 'required|string|max:80',
            'results.*.entryIds' => 'required|array|min:1|max:8',
            'results.*.entryIds.*' => 'required|integer|min:1',
        ])['results'];

        return DB::transaction(function () use ($request, $id, $rows) {
            $event = $this->event($id, true);
            $event->assertNotArchived();
            $this->require($event->competition_state === 'PUBLISHED'
                && in_array($event->status, [Tournament::STATUS_EN_DIRECT, Tournament::STATUS_TERMINE], true),
                'results', 'Saisissez les résultats après le début du tournoi et avant leur publication.');
            $confirmed = $this->confirmed($event);
            $seen = $results = [];
            foreach ($rows as $row) {
                $entries = array_map('intval', $row['entryIds']);
                $players = [];
                $category = null;
                foreach ($entries as $entryId) {
                    $entry = $confirmed->get($entryId);
                    $this->require($entry !== null && ! isset($seen[$entryId]), 'results', 'Un joueur confirmé ne peut figurer qu’une fois au classement.');
                    $category ??= $entry->category;
                    $this->require($category === $entry->category, 'results', 'Une ligne de classement doit appartenir à une seule catégorie.');
                    $seen[$entryId] = true;
                    $players[] = $entry->user->name;
                }
                $format = $event->competition_format;
                $this->require(match ($format) {
                    'SCRAMBLE' => count($entries) >= 2,
                    'MATCH_PLAY' => count($entries) <= 2,
                    default => count($entries) === 1,
                }, 'results', 'Le nombre de joueurs doit correspondre au format de compétition.');
                $this->require($format === 'MATCH_PLAY' || preg_match('/^\d+$/D', $row['score']) === 1,
                    'results', 'Saisissez un total entier de points ou de coups validé par le comité.');
                $results[] = ['rank' => (int) $row['rank'], 'score' => $row['score'], 'entryIds' => $entries,
                    'category' => $category, 'players' => $players];
            }
            usort($results, fn ($a, $b) => [$a['category'], $a['rank']] <=> [$b['category'], $b['rank']]);
            if ($event->competition_format !== 'MATCH_PLAY') {
                $previous = null;
                foreach ($results as $result) {
                    if ($previous && $previous['category'] === $result['category']) {
                        $delta = (int) $result['score'] - (int) $previous['score'];
                        $this->require(
                            ($result['rank'] !== $previous['rank'] || $delta === 0)
                                && ($event->competition_format === 'STABLEFORD' ? $delta <= 0 : $delta >= 0),
                            'results', 'Les rangs doivent suivre l’ordre des scores de la catégorie.',
                        );
                    }
                    $previous = $result;
                }
            }
            $event->update(['competition_results' => $results]);
            AuditEvent::record($request->user(), 'competition.results_saved', $event);

            return $this->successResponse($this->adminDto($event));
        }, 3);
    }

    private function confirmed(Tournament $event)
    {
        return $event->competitionEntries()->where('status', 'CONFIRMED')->with('user')->get()->keyBy('id');
    }

    private function promoteWaiting(Tournament $event, User $actor): void
    {
        if (! $event->competitionWindowOpen() || $event->competition_rules['approval']) {
            return;
        }

        $free = $event->max_participants - $event->competitionEntries()->where('status', 'CONFIRMED')->count();
        if ($free <= 0) {
            return;
        }

        $waiting = $event->competitionEntries()->where('status', 'WAITLISTED')->orderBy('updated_at')->orderBy('id')->limit($free)->get();
        foreach ($waiting as $entry) {
            $this->entryStatus($event, $entry, 'CONFIRMED');
            AuditEvent::record($actor, 'competition.waitlist_promoted', $entry);
        }
    }

    private function event(int $id, bool $lock = false): Tournament
    {
        return Tournament::whereNotNull('competition_format')->when($lock, fn ($query) => $query->lockForUpdate())->findOrFail($id);
    }

    private function admin(Request $request): void
    {
        abort_unless($request->user()->normalizedRole() === User::ROLE_ADMIN && $request->user()->status === 'ACTIVE', 403);
    }

    private function assertAccess(Tournament $event, User $user, ?string $code): void
    {
        abort_if($event->competition_state === 'DRAFT', 404);
        if ($event->competition_private) {
            throw_unless($event->competitionEntries()->where('user_id', $user->id)->exists()
                || ($code && Hash::check($code, $event->competition_invitation_hash)), PublicApiException::class, 404, 'Tournoi introuvable ou code incorrect.');
        }
    }

    private function local(string $value, string $field = 'date'): Carbon
    {
        $date = Carbon::createFromFormat('!Y-m-d\TH:i', $value, self::ZONE);
        $this->require($date->format('Y-m-d\TH:i') === $value, $field, 'Cette heure locale n’existe pas.');
        return $date->utc();
    }

    private function require(bool $ok, string $field, string $message): void
    {
        if (! $ok) {
            throw ValidationException::withMessages([$field => $message]);
        }
    }

    private function adminDto(Tournament $event): array
    {
        return $event->competitionDto() + [
            'clubId' => (string) $event->club_id, 'courseId' => (string) $event->golf_course_id,
            'private' => $event->competition_private,
            'adminGroups' => $event->competition_groups ?? [], 'adminResults' => $event->competition_results ?? [],
            'participants' => $event->competitionEntries()->with(['user', 'tournament'])->orderBy('id')->get()->map(fn ($entry) => $entry->toEntryDto()),
        ];
    }

    private function entryStatus(Tournament $event, CompetitionEntry $entry, string $status): void
    {
        $entry->update(['status' => $status]);
        $this->notify($event, $entry);
    }

    private function notify(Tournament $event, CompetitionEntry $entry): void
    {
        $title = match ($entry->status) {
            'CONFIRMED' => 'Inscription au tournoi confirmée',
            'PENDING' => 'Inscription en attente de validation',
            'WAITLISTED' => 'Inscription sur la liste d’attente',
            'REJECTED' => 'Inscription au tournoi refusée',
            'CANCELLED' => $event->competition_state === 'CANCELLED' ? 'Tournoi annulé' : 'Inscription au tournoi annulée',
        };
        Notification::create([
            'user_id' => $entry->user_id, 'title' => $title, 'message' => $event->name.' · '.$entry->reference,
            'type' => 'INFO',
        ]);
    }
}
