<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\CompetitionEntry;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class GuestMergeService
{
    private const REGISTRATION_MODELS = [TournamentRegistration::class, CompetitionEntry::class];

    private const STALE_PREVIEW = 'Les données ont changé. Consultez un nouvel aperçu avant de confirmer.';

    public function preview(User $actor, int $guestId, int $playerId): array
    {
        RegistrationService::assertAdmin($actor);
        $guest = Guest::findOrFail($guestId);
        $player = User::findOrFail($playerId);

        return $this->plan($actor, $guest, $player);
    }

    public function merge(User $actor, int $guestId, int $playerId, string $token): array
    {
        RegistrationService::assertAdmin($actor);

        return DB::transaction(function () use ($actor, $guestId, $playerId, $token) {
            // Use the same lock order as registration: tournaments before participants.
            $tournamentIds = [];
            foreach (self::REGISTRATION_MODELS as $model) {
                $tournamentIds = array_merge($tournamentIds, $model::where('guest_id', $guestId)->distinct()->pluck('tournament_id')->all());
            }
            $tournaments = Tournament::whereIn('id', $tournamentIds)->orderBy('id')->lockForUpdate()->get()->keyBy('id');
            $guest = Guest::lockForUpdate()->findOrFail($guestId);
            $player = User::lockForUpdate()->findOrFail($playerId);
            $plan = $this->plan($actor, $guest, $player, $tournaments);

            throw_if($plan['conflicts'], PublicApiException::class, 409, 'Le joueur possède déjà une inscription à un tournoi de cet invité.');
            throw_unless(hash_equals($plan['token'], $token), PublicApiException::class, 409, self::STALE_PREVIEW);

            foreach ($plan['registrations'] as $item) {
                $changes = ['user_id' => $player->id, 'guest_id' => null];
                if ($item['type'] === 'registrations' && $item['decisionStatus'] === 'CONFIRMED') {
                    $changes['active_key'] = 'user:'.$player->id;
                }
                DB::table($item['type'])->where('id', $item['id'])->update($changes);
            }
            $guest->forceFill(['merged_into_user_id' => $player->id, 'archived_at' => $guest->archived_at ?? now()])->save();
            AuditEvent::record($actor, 'guest.merge', $guest, [
                'guestId' => (string) $guest->id,
                'playerId' => (string) $player->id,
                'registrationCount' => count($plan['registrations']),
                'registrations' => $plan['registrations'],
            ]);

            return ['guest' => $guest->toGuestDto(), 'registrationCount' => count($plan['registrations'])];
        }, 3);
    }

    private function plan(User $actor, Guest $guest, User $player, ?Collection $lockedTournaments = null): array
    {
        throw_if($guest->merged_into_user_id !== null, PublicApiException::class, 409, 'Cet invité est déjà rattaché à un compte joueur.');
        throw_unless($player->normalizedRole() === User::ROLE_PLAYER, PublicApiException::class, 422, 'Sélectionnez un compte joueur.');

        $rows = collect();
        foreach (self::REGISTRATION_MODELS as $model) {
            $rows = $rows->concat($model::where('guest_id', $guest->id)->orderBy('id')
                ->when($lockedTournaments !== null, fn ($query) => $query->lockForUpdate())->get());
        }
        $tournamentIds = $rows->pluck('tournament_id')->unique()->values();
        if ($lockedTournaments !== null && $tournamentIds->diff($lockedTournaments->keys())->isNotEmpty()) {
            throw new PublicApiException(409, self::STALE_PREVIEW);
        }
        $tournaments = $lockedTournaments ?? Tournament::whereIn('id', $tournamentIds)->get()->keyBy('id');

        $conflictIds = collect();
        foreach (self::REGISTRATION_MODELS as $model) {
            $conflictIds = $conflictIds->concat($model::where('user_id', $player->id)->whereIn('tournament_id', $tournamentIds)
                ->when($lockedTournaments !== null, fn ($query) => $query->lockForUpdate())->pluck('tournament_id'));
        }
        $registrations = $rows->map(fn ($row) => [
            'id' => (string) $row->id,
            'type' => $row->getTable(),
            'tournamentId' => (string) $row->tournament_id,
            'tournamentName' => $tournaments[$row->tournament_id]->name,
            'status' => RegistrationPayments::registrationStatus($row),
            'decisionStatus' => $row->status,
            'reference' => $row->reference,
        ])->all();
        $conflicts = $conflictIds->unique()->sort()->values()->map(fn ($id) => [
            'tournamentId' => (string) $id,
            'tournamentName' => $tournaments[$id]->name,
        ])->all();
        $destination = [
            'id' => (string) $player->id,
            'name' => $player->name,
            'email' => $player->email,
        ];
        $token = hash_hmac('sha256', serialize([
            $actor->id, $guest->getAttributes(), $destination, $registrations, $conflicts,
            $rows->map(fn ($row) => $row->getAttributes())->all(),
        ]), config('app.key'));

        return ['guest' => $guest->toGuestDto(), 'player' => $destination, ...compact('registrations', 'conflicts', 'token')];
    }
}
