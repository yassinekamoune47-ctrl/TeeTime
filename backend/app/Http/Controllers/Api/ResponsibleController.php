<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\User;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

/** Super-admin management of CLUB_MANAGER accounts and their single club assignment. */
class ResponsibleController extends Controller
{
    use ApiResponseTrait;

    private const MANAGER_ROLES = [
        User::ROLE_MANAGER,
        'ROLE_'.User::ROLE_MANAGER,
        User::ROLE_CLUB_MANAGER,
        'ROLE_'.User::ROLE_CLUB_MANAGER,
    ];

    public function index(Request $request): JsonResponse
    {
        $this->admin($request);
        $filters = $request->validate([
            'search' => ['sometimes', 'string', 'max:120'],
            'status' => ['sometimes', Rule::in(User::STATUSES)],
            'clubId' => ['sometimes', 'nullable', 'integer', 'exists:clubs,id'],
            'perPage' => ['sometimes', 'integer', 'min:1', 'max:100'],
        ]);

        $query = User::with('managedClub')
            ->whereIn(DB::raw("REPLACE(REPLACE(UPPER(TRIM(role)), ' ', '_'), '-', '_')"), self::MANAGER_ROLES);
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(function ($q) use ($search) {
                $q->where('first_name', 'like', "%{$search}%")
                    ->orWhere('last_name', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }
        if ($filters['status'] ?? null) {
            $query->where('status', $filters['status']);
        }
        if ($filters['clubId'] ?? null) {
            $query->whereHas('managedClub', fn ($club) => $club->whereKey($filters['clubId']));
        }
        $page = $query->orderBy('last_name')->orderBy('first_name')
            ->paginate($filters['perPage'] ?? 20);

        return $this->successResponse([
            'items' => $page->getCollection()->map(fn (User $user) => $this->dto($user))->values()->all(),
            'clubs' => Club::orderBy('name')->get()->map(fn (Club $club) => [
                'id' => (string) $club->id,
                'name' => $club->localizedName(),
                'logoURL' => $club->logo_url ?? '/teepal-logo.png',
                'status' => $club->status ?? 'ACTIVE',
            ])->values()->all(),
            'pagination' => [
                'currentPage' => $page->currentPage(),
                'perPage' => $page->perPage(),
                'total' => $page->total(),
                'lastPage' => $page->lastPage(),
            ],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->admin($request);
        $data = $request->validate([
            'clubId' => ['required', 'integer', 'exists:clubs,id'],
            'firstName' => ['required', 'string', 'max:120'],
            'lastName' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email:rfc', 'max:255', Rule::unique('users', 'email')],
            'phone' => ['nullable', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'temporaryPassword' => ['required', 'string', 'min:12', 'max:255'],
            'status' => ['sometimes', Rule::in(User::STATUSES)],
        ]);

        $user = DB::transaction(function () use ($request, $data) {
            $club = Club::whereKey($data['clubId'])->lockForUpdate()->firstOrFail();
            abort_if($club->owner_id !== null, 409, 'Ce club possède déjà un responsable. Utilisez le changement d’affectation.');

            $user = User::create([
                'name' => trim($data['firstName'].' '.$data['lastName']),
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'email' => $data['email'],
                'phone_number' => $data['phone'] ?? null,
                'password' => Hash::make($data['temporaryPassword']),
                'role' => User::ROLE_CLUB_MANAGER,
                'status' => $data['status'] ?? User::STATUS_ACTIVE,
            ]);
            $club->owner()->associate($user);
            $club->save();

            AuditEvent::record($request->user(), 'club.manager.create', $user, ['clubId' => (string) $club->id]);
            $user->load('managedClub');

            return $user;
        }, 3);

        return $this->successResponse($this->dto($user), 'Responsable créé et affecté au club.', 201);
    }

    public function update(Request $request, User $responsible): JsonResponse
    {
        $this->admin($request);
        $this->assertResponsible($responsible);
        $data = $request->validate([
            'firstName' => ['sometimes', 'required', 'string', 'max:120'],
            'lastName' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['sometimes', 'required', 'email:rfc', 'max:255', Rule::unique('users', 'email')->ignore($responsible->id)],
            'phone' => ['sometimes', 'nullable', 'string', 'max:50', User::PHONE_NUMBER_RULE],
        ]);

        $attributes = [];
        foreach (['firstName' => 'first_name', 'lastName' => 'last_name', 'email' => 'email', 'phone' => 'phone_number'] as $input => $column) {
            if (array_key_exists($input, $data)) {
                $attributes[$column] = $data[$input];
            }
        }
        if (array_key_exists('firstName', $data) || array_key_exists('lastName', $data)) {
            $attributes['name'] = trim(($data['firstName'] ?? $responsible->first_name).' '.($data['lastName'] ?? $responsible->last_name));
        }
        DB::transaction(function () use ($request, $responsible, $attributes) {
            $locked = User::whereKey($responsible->id)->lockForUpdate()->firstOrFail();
            $locked->update($attributes);
            AuditEvent::record($request->user(), 'club.manager.update', $locked, ['fields' => array_keys($attributes)]);
        }, 3);

        return $this->successResponse($this->dto($responsible->refresh()->load('managedClub')), 'Informations du responsable mises à jour.');
    }

    public function setStatus(Request $request, User $responsible): JsonResponse
    {
        $this->admin($request);
        $this->assertResponsible($responsible);
        $data = $request->validate(['status' => ['required', Rule::in(User::STATUSES)]]);

        DB::transaction(function () use ($request, $responsible, $data) {
            $locked = User::whereKey($responsible->id)->lockForUpdate()->firstOrFail();
            $previous = $locked->status;
            $locked->update(['status' => $data['status']]);
            if ($data['status'] !== User::STATUS_ACTIVE) {
                $locked->tokens()->delete();
            }
            AuditEvent::record($request->user(), 'club.manager.status', $locked, [
                'before' => $previous, 'after' => $data['status'],
            ]);
        }, 3);

        return $this->successResponse($this->dto($responsible->refresh()->load('managedClub')), 'Statut du responsable mis à jour.');
    }

    public function resetPassword(Request $request, User $responsible): JsonResponse
    {
        $this->admin($request);
        $this->assertResponsible($responsible);
        $data = $request->validate(['temporaryPassword' => ['required', 'string', 'min:12', 'max:255']]);

        DB::transaction(function () use ($request, $responsible, $data) {
            $locked = User::whereKey($responsible->id)->lockForUpdate()->firstOrFail();
            $locked->update(['password' => Hash::make($data['temporaryPassword'])]);
            $locked->tokens()->delete();
            AuditEvent::record($request->user(), 'club.manager.password_reset', $locked, []);
        }, 3);

        return $this->successResponse(['id' => (string) $responsible->id], 'Mot de passe temporaire réinitialisé.');
    }

    public function reassignClub(Request $request, User $responsible): JsonResponse
    {
        $this->admin($request);
        $this->assertResponsible($responsible);
        $data = $request->validate(['clubId' => ['required', 'integer', 'exists:clubs,id']]);

        DB::transaction(function () use ($request, $responsible, $data) {
            $lockedUser = User::whereKey($responsible->id)->lockForUpdate()->firstOrFail();
            $target = Club::whereKey($data['clubId'])->lockForUpdate()->firstOrFail();
            abort_if($target->owner_id !== null && (int) $target->owner_id !== (int) $lockedUser->id, 409, 'Ce club possède déjà un responsable.');
            $previous = $lockedUser->managedClub;
            if ($previous && (int) $previous->id !== (int) $target->id) {
                $previous->owner()->dissociate();
                $previous->save();
            }
            if ((int) $target->owner_id !== (int) $lockedUser->id) {
                $target->owner()->associate($lockedUser);
                $target->save();
            }
            AuditEvent::record($request->user(), 'club.manager.reassign', $target, [
                'responsibleId' => (string) $lockedUser->id,
                'beforeClubId' => $previous ? (string) $previous->id : null,
                'afterClubId' => (string) $target->id,
            ]);
        }, 3);

        return $this->successResponse($this->dto($responsible->refresh()->load('managedClub')), 'Affectation du responsable mise à jour.');
    }

    private function admin(Request $request): void
    {
        abort_unless($request->user()?->isAdmin() && $request->user()->isActive(), 403);
    }

    private function assertResponsible(User $user): void
    {
        abort_unless(in_array($user->normalizedRole(), [User::ROLE_MANAGER], true), 404, 'Responsable introuvable.');
    }

    private function dto(User $user): array
    {
        $club = $user->managedClub;
        $dto = $user->toUserDto();
        $dto['club'] = $club ? [
            'id' => (string) $club->id,
            'name' => $club->localizedName(),
            'logoURL' => $club->logo_url ?? '/teepal-logo.png',
            'status' => $club->status ?? 'ACTIVE',
        ] : null;

        return $dto;
    }
}
