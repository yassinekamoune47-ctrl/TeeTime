<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\PublicApiException;
use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\User;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    private const NORMALIZED_STORED_ROLE = "REPLACE(REPLACE(UPPER(TRIM(role)), ' ', '_'), '-', '_')";

    use ApiResponseTrait;

    public function searchUsers(Request $request): JsonResponse
    {
        if (! $this->isAdmin($request->user())) {
            return $this->errorResponse('Accès réservé aux administrateurs.', 403);
        }

        $query = User::with('managedClub');

        if ($request->filled('firstName')) {
            $val = $request->input('firstName');
            $query->where(function ($q) use ($val) {
                $q->where('first_name', 'like', "%{$val}%")
                  ->orWhere('name', 'like', "%{$val}%");
            });
        }
        if ($request->filled('lastName')) {
            $query->where('last_name', 'like', '%' . $request->input('lastName') . '%');
        }
        if ($request->filled('email')) {
            $query->where('email', 'like', '%' . $request->input('email') . '%');
        }
        if ($request->filled('phoneNumber')) {
            $query->where('phone_number', 'like', '%' . $request->input('phoneNumber') . '%');
        }
        if ($request->filled('status')) {
            $request->validate(['status' => ['string', Rule::in(User::STATUSES)]], [
                'status.*' => 'Le statut doit être Actif ou Suspendu.',
            ]);
            $query->where('status', $request->input('status'));
        }
        if ($request->filled('role')) {
            $role = str_replace('ROLE_', '', $request->input('role'));
            if ($role === User::ROLE_CLUB_MANAGER) $role = User::ROLE_MANAGER;
            if ($role === User::ROLE_ADMIN) {
                $query->whereIn(DB::raw(self::NORMALIZED_STORED_ROLE), User::ADMIN_ROLE_ALIASES);
            } elseif (in_array($role, [User::ROLE_MANAGER, User::ROLE_PLAYER, User::ROLE_SCOREKEEPER], true)) {
                $query->whereIn(DB::raw(self::NORMALIZED_STORED_ROLE), [$role, 'ROLE_'.$role]);
            } else {
                $query->where('role', $role);
            }
        }
        if ($request->filled('gender')) {
            $query->where('gender', $request->input('gender'));
        }

        $page = (int) $request->input('page', 0);
        $size = (int) $request->input('size', 10);

        $users = $query->orderBy('id')->skip($page * $size)->take($size)->get();

        $dtos = $users->map(fn($u) => $u->toUserDto())->values()->all();

        return $this->successResponse($dtos, 'Users retrieved successfully', 200, [
            'length' => count($dtos),
        ]);
    }

    public function registrationHistory(Request $request, User $user): JsonResponse
    {
        abort_unless($this->isAdmin($request->user()), 403);
        $request->validate(['page' => 'sometimes|integer|min:1']);

        $history = function (string $table, string $source) use ($user) {
            return DB::table($table)
                ->join('tournaments', 'tournaments.id', '=', "{$table}.tournament_id")
                ->where("{$table}.user_id", $user->id)
                ->select(["{$table}.id", "{$table}.tournament_id", 'tournaments.name', "{$table}.status",
                    "{$table}.payment_status", "{$table}.created_at"])
                ->selectRaw('? as source', [$source]);
        };
        $entries = $history('registrations', 'registration')->unionAll($history('competition_entries', 'competition'));
        $page = DB::query()->fromSub($entries, 'history')
            ->orderByDesc('created_at')->orderBy('source')->orderByDesc('id')->paginate(10)
            ->through(function ($entry) {
                $entry->created_at = $entry->created_at ? \Illuminate\Support\Carbon::parse($entry->created_at, 'UTC')->toISOString() : null;
                return $entry;
            });

        return $this->successResponse($page);
    }

    public function getManagers(Request $request): JsonResponse
    {
        if (! $this->isAdmin($request->user())) {
            return $this->errorResponse('Accès réservé aux administrateurs.', 403);
        }

        $managers = User::with('managedClub')->whereIn(DB::raw("REPLACE(REPLACE(UPPER(TRIM(role)), ' ', '_'), '-', '_')"), [
            User::ROLE_MANAGER, 'ROLE_'.User::ROLE_MANAGER, User::ROLE_CLUB_MANAGER, 'ROLE_'.User::ROLE_CLUB_MANAGER,
        ])
            ->get();

        $dtos = $managers->map(function ($m) {
            return [
                'id' => (string) $m->id,
                'firstName' => $m->first_name ?? explode(' ', $m->name)[0],
                'lastName' => $m->last_name ?? (count(explode(' ', $m->name)) > 1 ? implode(' ', array_slice(explode(' ', $m->name), 1)) : ''),
                'email' => $m->email,
                'phoneNumber' => $m->phone_number,
                'status' => $m->status,
                'clubId' => $m->managedClub?->id ? (string) $m->managedClub->id : null,
            ];
        })->values()->all();

        return $this->successResponse($dtos, 'Managers retrieved successfully');
    }

    public function changeStatus(Request $request): JsonResponse
    {
        if (! $this->isAdmin($request->user())) {
            return $this->errorResponse('Seul un administrateur peut modifier le statut d’un compte.', 403);
        }

        $data = $request->validate([
            'userId' => ['required', 'integer', 'min:1'],
            'status' => ['required', 'string', Rule::in(User::STATUSES)],
        ], [
            'userId.*' => 'Sélectionnez un compte valide.',
            'status.*' => 'Le statut doit être Actif ou Suspendu.',
        ]);

        $userId = (int) $data['userId'];
        $actorId = $request->user()->id;
        $status = $data['status'];

        return DB::transaction(function () use ($userId, $actorId, $status) {
            // Lock administrator rows in a fixed order so concurrent suspensions
            // cannot each rely on the other administrator still being active.
            $administrators = User::query()
                ->whereIn(DB::raw(self::NORMALIZED_STORED_ROLE), User::ADMIN_ROLE_ALIASES)
                ->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $actor = $administrators->get($actorId);
            if (! $this->isAdmin($actor) || ! $actor->isActive()) {
                return $this->errorResponse('Votre compte ne peut plus modifier le statut des utilisateurs.', 403);
            }

            $user = $administrators->get($userId) ?? User::whereKey($userId)->lockForUpdate()->first();
            if (! $user) {
                return $this->errorResponse('Compte introuvable.', 404);
            }

            if ($status === User::STATUS_SUSPENDED) {
                if ($actor->is($user)) {
                    return $this->errorResponse('Vous ne pouvez pas suspendre votre propre compte.', 409);
                }
                if ($administrators->has($userId) && $user->isActive()
                    && ! $administrators->contains(fn (User $admin) => ! $admin->is($user)
                        && $admin->isActive())) {
                    return $this->errorResponse('Le dernier administrateur actif ne peut pas être suspendu.', 409);
                }
            }

            if ($user->status === $status) {
                return $this->successResponse($user->toUserDto(), 'Le compte possède déjà ce statut.');
            }

            $previousStatus = $user->status;
            $user->update(['status' => $status]);
            $suspended = $status === User::STATUS_SUSPENDED;
            AuditEvent::record($actor, $suspended ? 'user.suspend' : 'user.reactivate', $user, [
                'before' => $previousStatus,
                'after' => $status,
            ]);

            return $this->successResponse($user->toUserDto(), $suspended ? 'Compte suspendu.' : 'Compte réactivé.');
        }, 3);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        abort_unless($request->user()->isAdmin() && $request->user()->status === 'ACTIVE', 403);

        DB::transaction(function () use ($request, $id) {
            $user = User::whereKey($id)->lockForUpdate()->firstOrFail();
            if (! in_array($user->normalizedRole(), [User::ROLE_PLAYER, User::ROLE_MANAGER], true)) {
                throw new PublicApiException(409, 'Ce compte est protégé.');
            }

            $references = [
                'audit_events' => 'actor_id',
                'clubs' => 'owner_id',
                'competition_entries' => 'user_id',
                'membership_requests' => 'user_id',
                'notifications' => 'user_id',
                'product_orders' => 'user_id',
                'reservations' => 'user_id',
            ];
            foreach ($references as $table => $column) {
                if (DB::table($table)->where($column, $id)->exists()) {
                    throw new PublicApiException(409, 'Ce compte possède un historique ou des responsabilités. Suspendez-le pour le conserver.');
                }
            }
            if (DB::table('registrations')->where('user_id', $id)->orWhere('cancelled_by', $id)->exists()) {
                throw new PublicApiException(409, 'Ce compte possède un historique d’inscriptions. Suspendez-le pour le conserver.');
            }

            if ($user->normalizedRole() === User::ROLE_PLAYER) {
                AuditEvent::record($request->user(), 'participant.delete', $user);
            }
            $user->tokens()->delete();
            $user->delete();
        }, 3);

        return $this->successResponse(null, 'Compte supprimé.');
    }

    public function updateMyData(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Veuillez vous reconnecter.', 401);
        }

        // Licence remains immutable here.
        $validated = $request->validate([
            'firstName' => 'required|string|max:100',
            'lastName' => 'required|string|max:100',
            'gender' => 'required|string|in:MALE,FEMALE',
            'countryCallingCode' => ['required', 'string', User::COUNTRY_CALLING_CODE_RULE],
            'phoneNumber' => ['required', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'bio' => 'nullable|string',
            'birthDate' => 'nullable|date',
            'currentHandicap' => array_merge(['sometimes', 'required'], \App\Services\RegistrationService::handicapRules()),
        ]);

        DB::transaction(function () use ($user, $validated) {
            if (array_key_exists('currentHandicap', $validated)) {
                app(\App\Services\TournamentHandicapFreeze::class)->beforeProfileChange('user_id', $user->id);
            }
            $user = User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            $user->update([
                'name' => trim($validated['firstName'] . ' ' . $validated['lastName']),
                'first_name' => $validated['firstName'],
                'last_name' => $validated['lastName'],
                'country_calling_code' => $validated['countryCallingCode'],
                'phone_number' => $validated['phoneNumber'],
                'gender' => $validated['gender'],
                'bio' => $validated['bio'] ?? null,
                'birth_date' => $validated['birthDate'] ?? null,
                'current_handicap' => $validated['currentHandicap'] ?? $user->getRawOriginal('current_handicap'),
            ]);

        }, 3);

        return $this->successResponse($user->refresh()->toUserDto(), 'Profil mis à jour.');
    }

    public function updateMyPassword(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Veuillez vous reconnecter.', 401);
        }

        $request->validate([
            'password' => 'required|string',
            'newPassword' => 'required|string|min:6',
        ]);

        if (! Hash::check($request->input('password'), $user->password)) {
            return $this->errorResponse('Le mot de passe actuel est incorrect.', 400);
        }

        $user->update([
            'password' => $request->input('newPassword'),
        ]);

        return $this->successResponse(null, 'Mot de passe mis à jour.');
    }

    public function updateMyProfilePicture(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Veuillez vous reconnecter.', 401);
        }

        if ($request->hasFile('profilePic')) {
            $path = $request->file('profilePic')->store('avatars', 'public');
            $user->update(['avatar_url' => '/storage/' . $path]);
        }

        return $this->successResponse($user->toUserDto(), 'Photo de profil mise à jour.');
    }

    private function isAdmin(?User $user): bool
    {
        return $user?->isAdmin() === true;
    }
}
