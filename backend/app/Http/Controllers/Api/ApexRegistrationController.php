<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Services\GuestMergeService;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\RegistrationService;
use App\Services\RegistrationPayments;
use App\Services\TournamentHandicapFreeze;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ApexRegistrationController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private RegistrationService $registrations) {}

    public function store(Request $request, string $id): JsonResponse
    {
        $registration = $this->registrations->register($request->user(), $id);

        return $this->successResponse($registration->toRegistrationDto($request->user()), 'Inscription enregistrée.', 201);
    }

    public function manualAdd(Request $request, string $id): JsonResponse
    {
        $registration = $this->registrations->register($request->user(), $id, $request->all(), true);

        return $this->successResponse($registration->toRegistrationDto($request->user()), 'Inscription enregistrée.', 201);
    }

    public function cancel(Request $request, string $id): JsonResponse
    {
        $registration = $this->registrations->cancel($request->user(), $id);

        return $this->successResponse($registration->toRegistrationDto($request->user()), 'Inscription annulée.');
    }

    public function updateHandicap(Request $request, string $id): JsonResponse
    {
        $registration = $this->registrations->updateHandicap($request->user(), $id, $request->input('handicapEvent'));

        return $this->successResponse($registration->toRegistrationDto($request->user()), 'Handicap du tournoi modifié.');
    }

    public function updatePayment(Request $request, string $id): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $entry = $this->registrations->changePayment($request->user(), $id, RegistrationPayments::validate($request));

        return $this->successResponse($entry->toRegistrationDto($request->user()), 'Paiement mis à jour.');
    }

    public function mine(Request $request): JsonResponse
    {
        RegistrationService::assertPlayer($request->user());
        app(TournamentHandicapFreeze::class)->closeDueTournaments(Tournament::legacy()
            ->whereHas('activeRegistrations', fn (Builder $entries) => $entries->where('user_id', $request->user()->id)));
        $query = $this->registrationQuery($request)->where('user_id', $request->user()->id)->orderByDesc('id');

        return $this->successResponse($this->page($request, $query)->get()->map(fn ($row) => $row->toRegistrationDto($request->user()))->all());
    }

    public function participants(Request $request, string $id): JsonResponse
    {
        $actor = $request->user();
        abort_unless($actor->status === 'ACTIVE' && ($actor->isAdmin() || $actor->normalizedRole() === User::ROLE_PLAYER), 403, 'Vous ne pouvez pas accéder à cette ressource.');
        // Even administrators use the admin endpoint for private drafts.
        $tournament = Tournament::legacy()->publicCatalog()->find($id);
        abort_unless($tournament, 404, 'Ressource introuvable.');
        app(TournamentHandicapFreeze::class)->freezeIfDue($tournament);
        $query = RegistrationPayments::settled($this->registrationQuery($request)->where('tournament_id', $id)->where('status', 'CONFIRMED'))->orderBy('id');

        return $this->successResponse($this->page($request, $query)->get()->map(fn ($row) => $row->toParticipantDto())->all());
    }

    public function adminIndex(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        app(TournamentHandicapFreeze::class)->closeDueTournaments(Tournament::legacy());

        return $this->adminRegistrations($request);
    }

    public function adminList(Request $request, string $id): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $tournament = Tournament::legacy()->find($id);
        abort_unless($tournament, 404, 'Ressource introuvable.');
        app(TournamentHandicapFreeze::class)->freezeIfDue($tournament);
        return $this->adminRegistrations($request, $id);
    }

    private function adminRegistrations(Request $request, ?string $id = null): JsonResponse
    {
        $query = $this->registrationQuery($request)->orderByDesc('id');
        if ($id !== null) {
            $query->where('tournament_id', $id);
        }

        return $this->successResponse($this->page($request, $query)->get()->map(fn ($row) => $row->toRegistrationDto($request->user()))->all());
    }

    public function export(Request $request, string $id): StreamedResponse
    {
        RegistrationService::assertAdmin($request->user());
        $tournament = Tournament::find($id);
        abort_unless($tournament, 404, 'Ressource introuvable.');
        app(TournamentHandicapFreeze::class)->freezeIfDue($tournament);
        $managed = $tournament->competition_format !== null;
        $headers = $managed
            ? ['Participant', 'Catégorie', 'Statut', 'Référence', 'Date inscription', 'Handicap tournoi']
            : ['Participant', 'Catégorie', 'Statut', 'Origine', 'Date inscription', 'Handicap tournoi'];
        $headers = [...$headers, 'Statut du paiement', 'Montant (MAD)'];
        $rows = $managed
            ? RegistrationPayments::filters($tournament->competitionEntries()->getQuery(), $request)->with(['user', 'guest'])->lazyById(200)->map(fn ($row) => [
                $row->participantName(), $row->category, RegistrationPayments::registrationStatus($row), $row->reference, $row->created_at?->toISOString(), $row->handicap,
                $row->payment_status ?? RegistrationPayments::UNTRACKED, $row->payment_amount,
            ])
            : $this->registrationQuery($request)->where('tournament_id', $id)->lazyById(200)->map(fn ($row) => [
                $row->participantName(), $row->category, RegistrationPayments::registrationStatus($row), $row->origin, $row->created_at?->toISOString(), $row->handicap_event,
                $row->payment_status ?? RegistrationPayments::UNTRACKED, $row->payment_amount,
            ]);
        $archived = $tournament->status === Tournament::STATUS_ARCHIVE;
        $info = $archived ? [
            'Tournoi' => $tournament->name,
            'Statut du tournoi' => $tournament->status,
            'Date du tournoi' => $tournament->date?->toISOString(),
            'Lieu' => $tournament->location,
            'Parcours' => $tournament->golfCourse?->name ?? $tournament->course_name,
            'Ouverture des inscriptions' => $tournament->registration_opens_at?->toISOString(),
            'Clôture des inscriptions' => $tournament->registration_closes_at?->toISOString(),
        ] : [];
        AuditEvent::record($request->user(), 'registration.export', $tournament);

        return response()->streamDownload(function () use ($rows, $headers, $info) {
            $out = fopen('php://output', 'wb');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, [...$headers, ...array_keys($info)], ';', '"', '');
            $hasRows = false;
            foreach ($rows as $row) {
                $hasRows = true;
                fputcsv($out, array_map(self::safeCsvCell(...), [...$row, ...array_values($info)]), ';', '"', '');
            }
            if (! $hasRows && $info) {
                fputcsv($out, array_map(self::safeCsvCell(...), [...array_fill(0, count($headers), ''), ...array_values($info)]), ';', '"', '');
            }
            fclose($out);
        }, 'apex-participants-'.$tournament->id.'.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store']);
    }

    public static function safeCsvCell(mixed $value): string
    {
        $value = (string) $value;
        // Prefix dangerous formula characters AND leading whitespace/control characters.
        return preg_match('/^[\s\p{Z}\x{FEFF}\x00-\x1F=+\-@]/u', $value) ? "'".$value : $value;
    }

    public function participantDeletionPreview(Request $request, string $kind, int $id, \App\Services\ParticipantDeletionService $service): JsonResponse
    {
        $plan = $service->preview($request->user(), $kind, $id);

        return $this->successResponse(array_intersect_key($plan, array_flip(['items', 'registrationCount', 'blockers', 'token'])));
    }

    public function deleteParticipant(Request $request, string $kind, int $id, \App\Services\ParticipantDeletionService $service): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate(['confirmed' => 'required|accepted', 'token' => 'required|string|size:64']);
        $service->delete($request->user(), $kind, $id, $data['token']);

        return $this->successResponse(null, 'Participant supprimé.');
    }

    public function players(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $this->validateList($request);
        $query = User::whereIn('role', ['PLAYER', 'ROLE_PLAYER']);
        $this->filterName($query, $request->input('q'), true);

        return $this->successResponse($this->page($request, $query->orderBy('id'))->get()->map($this->playerDto(...))->all());
    }

    public function updatePlayer(Request $request, string $id): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate([
            'firstName' => 'sometimes|required|string|max:100',
            'lastName' => 'sometimes|required|string|max:100',
            'phoneNumber' => ['sometimes', 'required', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'gender' => 'sometimes|required|in:MALE,FEMALE',
            'currentHandicap' => array_merge(['sometimes', 'required'], RegistrationService::handicapRules()),
            'email' => 'missing',
        ], [
            'email.missing' => 'L’adresse e-mail du joueur ne peut pas être modifiée.',
            'phoneNumber.regex' => 'Indiquez un numéro de téléphone valide.',
        ]);
        if ($data === []) {
            throw \Illuminate\Validation\ValidationException::withMessages(['player' => 'Indiquez au moins une information à modifier.']);
        }

        $player = DB::transaction(function () use ($request, $id, $data) {
            if (array_key_exists('currentHandicap', $data)) {
                app(TournamentHandicapFreeze::class)->beforeProfileChange('user_id', $id);
            }
            $player = User::whereKey($id)->lockForUpdate()->first();
            abort_unless($player && $player->normalizedRole() === User::ROLE_PLAYER, 404, 'Ressource introuvable.');
            $profileFields = ['firstName' => 'first_name', 'lastName' => 'last_name', 'phoneNumber' => 'phone_number', 'gender' => 'gender'];
            $before = $after = [];
            foreach ($profileFields as $field => $column) {
                if (array_key_exists($field, $data) && $data[$field] !== $player->{$column}) {
                    $before[$field] = $player->{$column};
                    $player->{$column} = $after[$field] = $data[$field];
                }
            }
            if (isset($after['firstName']) || isset($after['lastName'])) {
                $profile = $player->toUserDto();
                $player->name = trim($profile['firstName'].' '.$profile['lastName']);
            }
            $previousHandicap = $player->current_handicap;
            if (array_key_exists('currentHandicap', $data)) {
                $player->current_handicap = $data['currentHandicap'];
            }
            $handicapChanged = $player->isDirty('current_handicap');
            if ($player->isDirty()) {
                $player->save();
            }
            if ($after !== []) {
                AuditEvent::record($request->user(), 'player.profile', $player, compact('before', 'after'));
            }
            if ($handicapChanged) {
                AuditEvent::record($request->user(), 'player.handicap', $player, [
                    'before' => $previousHandicap, 'after' => $player->current_handicap,
                ]);
            }

            return $player;
        }, 3);

        return $this->successResponse($this->playerDto($player));
    }

    public function guests(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $this->validateList($request);
        $query = Guest::query();
        $this->filterName($query, $request->input('q'), true);

        return $this->successResponse($this->page($request, $query->orderBy('id'))->get()->map(fn ($guest) => $guest->toGuestDto())->all());
    }

    public function guestMergePreview(Request $request, int $id, GuestMergeService $service): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate(['playerId' => 'required|integer|min:1']);

        return $this->successResponse($service->preview($request->user(), $id, (int) $data['playerId']));
    }

    public function mergeGuest(Request $request, int $id, GuestMergeService $service): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $data = $request->validate([
            'playerId' => 'required|integer|min:1',
            'confirmed' => 'required|accepted',
            'token' => 'required|string|size:64',
        ]);

        return $this->successResponse($service->merge($request->user(), $id, (int) $data['playerId'], $data['token']));
    }

    public function createGuest(Request $request): JsonResponse
    {
        $guest = $this->registrations->createGuest($request->user(), $request->all());

        return $this->successResponse($guest->toGuestDto(), 'Invité créé.', 201);
    }

    public function updateGuest(Request $request, string $id): JsonResponse
    {
        $guest = $this->registrations->updateGuest($request->user(), $id, $request->all());

        return $this->successResponse($guest->toGuestDto(), 'Invité modifié.');
    }

    public function archiveGuest(Request $request, string $id): JsonResponse
    {
        $data = $request->validate(['archived' => 'required|boolean']);
        $guest = $this->registrations->setGuestArchived($request->user(), $id, $data['archived']);

        return $this->successResponse($guest->toGuestDto(), $data['archived'] ? 'Invité archivé.' : 'Invité réactivé.');
    }

    public function dashboard(Request $request): JsonResponse
    {
        RegistrationService::assertAdmin($request->user());
        $registrations = TournamentRegistration::whereHas('tournament', fn (Builder $events) => $events->legacy());

        return $this->successResponse([
            'tournaments' => Tournament::legacy()->count(),
            'openTournaments' => Tournament::legacy()->where('status', Tournament::STATUS_INSCRIPTIONS_OUVERTES)->count(),
            'confirmedRegistrations' => RegistrationPayments::settled((clone $registrations)->where('status', 'CONFIRMED'))->count(),
            'cancelledRegistrations' => (clone $registrations)->where('status', 'CANCELLED')->count(),
            'players' => User::whereIn('role', ['PLAYER', 'ROLE_PLAYER'])->count(),
            'guests' => Guest::count(),
            'recentRegistrations' => $registrations->with(['tournament', 'user', 'guest'])->latest('id')->limit(10)->get()
                ->map(fn ($row) => $row->toRegistrationDto($request->user()))->all(),
        ]);
    }

    private function registrationQuery(Request $request): Builder
    {
        $this->validateList($request);
        $request->validate(['category' => 'nullable|in:FIRST_SERIES,SECOND_SERIES', 'status' => 'nullable|in:CONFIRMED,CANCELLED,PENDING_PAYMENT,PAYMENT_FAILED,INVITED']);
        $query = RegistrationPayments::filters(TournamentRegistration::with(['tournament', 'user', 'guest'])
            ->whereHas('tournament', fn (Builder $events) => $events->legacy()), $request);
        if ($request->filled('category')) {
            $query->where('category', $request->input('category'));
        }
        match ($request->input('status')) {
            'CONFIRMED' => RegistrationPayments::settled($query->where('status', 'CONFIRMED')),
            'CANCELLED' => $query->where('status', 'CANCELLED'),
            'PENDING_PAYMENT' => $query->where('status', 'CONFIRMED')->where('payment_status', RegistrationPayments::PENDING)->whereNull('invited_at'),
            'INVITED' => $query->where('status', 'CONFIRMED')->where('payment_status', RegistrationPayments::PENDING)->whereNotNull('invited_at'),
            'PAYMENT_FAILED' => $query->where('status', 'CONFIRMED')->where('payment_status', RegistrationPayments::FAILED),
            default => null,
        };
        if ($request->filled('q')) {
            $query->where(function ($nested) use ($request) {
                $nested->whereHas('user', fn ($users) => $this->filterName($users, $request->input('q')))
                    ->orWhereHas('guest', fn ($guests) => $this->filterName($guests, $request->input('q')));
            });
        }

        return $query;
    }

    private function filterName(Builder $query, ?string $text, bool $contacts = false): void
    {
        foreach (preg_split('/\s+/u', trim($text ?? ''), -1, PREG_SPLIT_NO_EMPTY) as $term) {
            $query->where(function ($nested) use ($term, $contacts) {
                $nested->where('first_name', 'like', '%'.$term.'%')->orWhere('last_name', 'like', '%'.$term.'%');
                if ($contacts) {
                    $nested->orWhere('email', 'like', '%'.$term.'%')->orWhere('phone_number', 'like', '%'.$term.'%');
                }
            });
        }
    }

    private function validateList(Request $request): void
    {
        $request->validate([
            'q' => 'nullable|string|max:200',
            'page' => 'sometimes|integer|min:0|max:100000',
            'size' => 'sometimes|integer|min:1|max:100',
            'limit' => 'sometimes|integer|min:1|max:100',
        ]);
    }

    private function page(Request $request, Builder $query): Builder
    {
        $size = (int) $request->input('size', $request->input('limit', 50));

        return $query->skip((int) $request->input('page', 0) * $size)->take($size);
    }

    private function playerDto(User $player): array
    {
        return Arr::only($player->toUserDto(), ['id', 'firstName', 'lastName', 'email', 'phoneNumber', 'gender', 'currentHandicap', 'frmglLicenseNumber', 'status']);
    }
}
