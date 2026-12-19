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

class ClubManagerController extends Controller
{
    use ApiResponseTrait;

    public function store(Request $request, Club $club): JsonResponse
    {
        abort_unless($request->user()?->isAdmin() && $request->user()->isActive(), 403);

        $data = $request->validate([
            'firstName' => ['required', 'string', 'max:120'],
            'lastName' => ['required', 'string', 'max:120'],
            'email' => ['required', 'email:rfc', 'max:255', Rule::unique('users', 'email')],
            'phone' => ['nullable', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'temporaryPassword' => ['required', 'string', 'min:12', 'max:255'],
            'status' => ['required', Rule::in(User::STATUSES)],
        ]);

        $manager = DB::transaction(function () use ($request, $club, $data) {
            $lockedClub = Club::whereKey($club->id)->lockForUpdate()->firstOrFail();
            abort_if($lockedClub->owner_id, 409, 'Ce club possède déjà un responsable. Utilisez l’action de remplacement.');

            $name = trim($data['firstName'].' '.$data['lastName']);
            $manager = User::create([
                'name' => $name,
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'email' => $data['email'],
                'phone_number' => $data['phone'] ?? null,
                'password' => Hash::make($data['temporaryPassword']),
                'role' => User::ROLE_CLUB_MANAGER,
                'status' => $data['status'],
            ]);
            $lockedClub->owner()->associate($manager);
            $lockedClub->save();

            AuditEvent::record($request->user(), 'club.manager.create', $manager, [
                'clubId' => (string) $lockedClub->id,
                'status' => $manager->status,
            ]);

            return $manager;
        }, 3);

        return $this->successResponse([
            'manager' => $manager->toUserDto(),
            'club' => $club->fresh()->load('owner')->toClubDto(),
        ], 'Responsable créé et affecté au club.', 201);
    }

    public function update(Request $request, Club $club): JsonResponse
    {
        abort_unless($request->user()?->isAdmin() && $request->user()->isActive(), 403);
        $data = $request->validate([
            'firstName' => ['sometimes', 'required', 'string', 'max:120'],
            'lastName' => ['sometimes', 'required', 'string', 'max:120'],
            'email' => ['sometimes', 'required', 'email:rfc', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:50', User::PHONE_NUMBER_RULE],
        ]);

        $manager = DB::transaction(function () use ($request, $club, $data) {
            $lockedClub = Club::whereKey($club->id)->lockForUpdate()->firstOrFail();
            abort_unless($lockedClub->owner_id, 404, 'Aucun responsable n’est affecté à ce club.');
            $manager = User::whereKey($lockedClub->owner_id)->lockForUpdate()->firstOrFail();
            abort_unless($manager->normalizedRole() === User::ROLE_MANAGER, 409, 'Le compte affecté n’est pas un compte responsable.');
            if (array_key_exists('email', $data)) {
                validator($data, ['email' => [Rule::unique('users', 'email')->ignore($manager->id)]])->validate();
            }
            $before = $manager->only(['name', 'first_name', 'last_name', 'email', 'phone_number']);
            $attributes = [];
            foreach (['firstName' => 'first_name', 'lastName' => 'last_name', 'email' => 'email', 'phone' => 'phone_number'] as $input => $column) {
                if (array_key_exists($input, $data)) $attributes[$column] = $data[$input];
            }
            if (array_key_exists('firstName', $data) || array_key_exists('lastName', $data)) {
                $attributes['name'] = trim(($data['firstName'] ?? $manager->first_name).' '.($data['lastName'] ?? $manager->last_name));
            }
            $manager->update($attributes);
            AuditEvent::record($request->user(), 'club.manager.update', $manager, [
                'clubId' => (string) $lockedClub->id,
                'fields' => array_keys($attributes),
                'before' => $before,
            ]);

            return $manager;
        }, 3);

        return $this->successResponse($manager->fresh()->toUserDto(), 'Informations du responsable mises à jour.');
    }

    public function resetPassword(Request $request, Club $club): JsonResponse
    {
        abort_unless($request->user()?->isAdmin() && $request->user()->isActive(), 403);
        $data = $request->validate(['temporaryPassword' => ['required', 'string', 'min:12', 'max:255']]);
        $manager = DB::transaction(function () use ($request, $club, $data) {
            $lockedClub = Club::whereKey($club->id)->lockForUpdate()->firstOrFail();
            abort_unless($lockedClub->owner_id, 404, 'Aucun responsable n’est affecté à ce club.');
            $manager = User::whereKey($lockedClub->owner_id)->lockForUpdate()->firstOrFail();
            abort_unless($manager->normalizedRole() === User::ROLE_MANAGER, 409, 'Le compte affecté n’est pas un compte responsable.');
            $manager->update(['password' => Hash::make($data['temporaryPassword'])]);
            $manager->tokens()->delete();
            AuditEvent::record($request->user(), 'club.manager.password_reset', $manager, ['clubId' => (string) $lockedClub->id]);

            return $manager;
        }, 3);

        return $this->successResponse(['id' => (string) $manager->id], 'Mot de passe temporaire réinitialisé.');
    }

    public function setStatus(Request $request, Club $club): JsonResponse
    {
        abort_unless($request->user()?->isAdmin() && $request->user()->isActive(), 403);
        $data = $request->validate(['status' => ['required', Rule::in(User::STATUSES)]]);
        $manager = DB::transaction(function () use ($request, $club, $data) {
            $lockedClub = Club::whereKey($club->id)->lockForUpdate()->firstOrFail();
            abort_unless($lockedClub->owner_id, 404, 'Aucun responsable n’est affecté à ce club.');
            $manager = User::whereKey($lockedClub->owner_id)->lockForUpdate()->firstOrFail();
            abort_unless($manager->normalizedRole() === User::ROLE_MANAGER, 409, 'Le compte affecté n’est pas un compte responsable.');
            $previous = $manager->status;
            $manager->update(['status' => $data['status']]);
            if ($data['status'] !== User::STATUS_ACTIVE) $manager->tokens()->delete();
            AuditEvent::record($request->user(), $data['status'] === User::STATUS_ACTIVE ? 'club.manager.reactivate' : 'club.manager.deactivate', $manager, [
                'clubId' => (string) $lockedClub->id,
                'before' => $previous,
                'after' => $data['status'],
            ]);

            return $manager;
        }, 3);

        return $this->successResponse($manager->fresh()->toUserDto(), 'Statut du responsable mis à jour.');
    }
}
