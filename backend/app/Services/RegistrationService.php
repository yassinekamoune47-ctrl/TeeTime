<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

class RegistrationService
{
    public static function handicapRules(): array
    {
        // Validate BEFORE Eloquent/SQL decimal casts: 9.09 must never become 9.1.
        return ['numeric', 'between:0,18', 'regex:/^\d{1,2}(?:\.\d)?$/D'];
    }

    public static function validHandicap(mixed $value): bool
    {
        return $value !== null && Validator::make(['handicap' => $value], [
            'handicap' => array_merge(['required'], self::handicapRules()),
        ])->passes();
    }

    public static function category(mixed $handicap): string
    {
        return (float) $handicap <= 9.0 ? 'FIRST_SERIES' : 'SECOND_SERIES';
    }

    public static function assertAdmin(User $actor): void
    {
        throw_unless($actor->isAdmin() && $actor->isActive(), PublicApiException::class, 403, 'Accès réservé aux administrateurs.');
    }

    public static function assertPlayer(User $actor): void
    {
        throw_unless($actor->normalizedRole() === User::ROLE_PLAYER && $actor->status === 'ACTIVE', PublicApiException::class, 403, 'Cette action est réservée aux joueurs actifs.');
    }

    public static function guestRules(string $prefix = ''): array
    {
        return [
            $prefix.'firstName' => 'required|string|max:100',
            $prefix.'lastName' => 'required|string|max:100',
            $prefix.'gender' => 'required|in:MALE,FEMALE',
            $prefix.'currentHandicap' => array_merge(['required'], self::handicapRules()),
            $prefix.'email' => 'nullable|email|max:255',
            $prefix.'phoneNumber' => 'nullable|string|max:50',
        ];
    }

    public function createGuest(User $actor, array $input): Guest
    {
        self::assertAdmin($actor);
        $data = Validator::make($input, self::guestRules())->validate();

        return DB::transaction(function () use ($actor, $data) {
            $guest = Guest::create([
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'gender' => $data['gender'],
                'current_handicap' => $data['currentHandicap'],
                'email' => $data['email'] ?? null,
                'phone_number' => $data['phoneNumber'] ?? null,
            ]);
            AuditEvent::record($actor, 'guest.create', $guest);

            return $guest;
        });
    }

    public function updateGuest(User $actor, string $id, array $input): Guest
    {
        self::assertAdmin($actor);
        $data = Validator::make($input, self::guestRules())->validate();

        return DB::transaction(function () use ($actor, $id, $data) {
            $guest = Guest::whereKey($id)->lockForUpdate()->first();
            abort_unless($guest, 404, 'Ressource introuvable.');
            $before = $guest->toGuestDto();
            $guest->update([
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'gender' => $data['gender'],
                'current_handicap' => $data['currentHandicap'],
                'email' => $data['email'] ?? null,
                'phone_number' => $data['phoneNumber'] ?? null,
            ]);
            AuditEvent::record($actor, 'guest.update', $guest, ['before' => $before, 'after' => $guest->toGuestDto()]);

            return $guest;
        });
    }

    public function setGuestArchived(User $actor, string $id, bool $archived): Guest
    {
        self::assertAdmin($actor);

        return DB::transaction(function () use ($actor, $id, $archived) {
            $guest = Guest::whereKey($id)->lockForUpdate()->first();
            abort_unless($guest, 404, 'Ressource introuvable.');
            $guest->update(['archived_at' => $archived ? ($guest->archived_at ?? now()) : null]);
            AuditEvent::record($actor, $archived ? 'guest.archive' : 'guest.restore', $guest);

            return $guest;
        });
    }

    public function register(User $actor, string $tournamentId, array $input = [], bool $manual = false): TournamentRegistration
    {
        $manual ? self::assertAdmin($actor) : self::assertPlayer($actor);
        if ($manual) {
            $data = Validator::make($input, [
                'userId' => 'sometimes|required|integer|min:1',
                'guestId' => 'sometimes|required|integer|min:1',
                'guest' => 'sometimes|required|array:firstName,lastName,gender,currentHandicap,email,phoneNumber',
                'handicapEvent' => array_merge(['sometimes', 'required'], self::handicapRules()),
            ])->validate();
            if (count(array_intersect(['userId', 'guestId', 'guest'], array_keys($data))) !== 1) {
                throw ValidationException::withMessages(['participant' => 'Indiquez exactement un joueur ou un invité.']);
            }
        } else {
            // Self registration intentionally accepts no identity, role, snapshot, or lifecycle data.
            $data = ['userId' => $actor->id];
        }

        return DB::transaction(function () use ($actor, $tournamentId, $data, $manual) {
            // Global lock order: tournament FIRST, then registration/participant.
            // All capacity, close, delete, cancel and event-handicap operations share this lock.
            $tournament = Tournament::legacy()->whereKey($tournamentId)->lockForUpdate()->first();
            abort_unless($tournament, 404, 'Ressource introuvable.');
            $this->assertOpen($tournament);
            if ($tournament->max_participants !== null && $tournament->confirmedRegistrations()->count() >= $tournament->max_participants) {
                throw ValidationException::withMessages(['registration' => 'Le tournoi est complet.']);
            }

            if (isset($data['userId'])) {
                $participant = User::whereKey($data['userId'])->lockForUpdate()->first();
                throw_unless($participant && $participant->normalizedRole() === User::ROLE_PLAYER && $participant->status === 'ACTIVE', PublicApiException::class, 422, 'Participant indisponible.');
                $userId = $participant->id;
                $guestId = null;
                $origin = $manual ? 'ADMIN' : 'PLAYER';
                $key = 'user:'.$userId;
            } else {
                $participant = isset($data['guest'])
                    ? $this->createGuest($actor, $data['guest'])
                    : Guest::whereKey($data['guestId'])->lockForUpdate()->first();
                throw_unless($participant && $participant->archived_at === null, PublicApiException::class, 422, 'Participant indisponible.');
                $userId = null;
                $guestId = $participant->id;
                $origin = 'GUEST';
                $key = 'guest:'.$guestId;
            }
            if ($tournament->registrations()->where('active_key', $key)->exists()) {
                throw ValidationException::withMessages(['registration' => 'Ce participant est déjà inscrit.']);
            }
            $handicap = $data['handicapEvent'] ?? $participant->getRawOriginal('current_handicap');
            if (! self::validHandicap($handicap)) {
                throw ValidationException::withMessages(['currentHandicap' => 'Complétez votre handicap (0 à 18, une décimale maximum) avant de vous inscrire.']);
            }
            $registration = $tournament->registrations()->create([
                'user_id' => $userId,
                'guest_id' => $guestId,
                'status' => 'CONFIRMED',
                'origin' => $origin,
                'handicap_event' => $handicap,
                'category' => self::category($handicap),
                'active_key' => $key,
            ]);
            $tournament->markRegistrationHistory();
            AuditEvent::record($actor, $manual ? 'registration.manual_add' : 'registration.create', $registration, [
                'tournamentId' => (string) $tournament->id,
                'origin' => $origin,
            ]);
            app(TestDataService::class)->inheritRegistrationMarker($actor, $tournament, $participant, $registration);

            return $registration->load(['tournament', 'user', 'guest']);
        }, 3);
    }

    public function cancel(User $actor, string $registrationId): TournamentRegistration
    {
        $actor->isAdmin() ? self::assertAdmin($actor) : self::assertPlayer($actor);

        return $this->withLockedRegistration($registrationId, function (TournamentRegistration $registration, Tournament $tournament) use ($actor) {
            if (! $actor->isAdmin()) {
                abort_unless($registration->user_id === $actor->id, 404, 'Ressource introuvable.');
                $this->assertOpen($tournament);
            }
            $tournament->assertNotArchived();
            if ($registration->status !== 'CONFIRMED') {
                throw ValidationException::withMessages(['registration' => 'Cette inscription est déjà annulée.']);
            }
            $registration->update([
                'status' => 'CANCELLED',
                'active_key' => null,
                'cancelled_at' => now(),
                'cancelled_by' => $actor->id,
            ]);
            AuditEvent::record($actor, 'registration.cancel', $registration, ['tournamentId' => (string) $tournament->id]);

            return $registration->load(['tournament', 'user', 'guest']);
        });
    }

    public function updateHandicap(User $actor, string $registrationId, mixed $handicap): TournamentRegistration
    {
        self::assertAdmin($actor);
        Validator::make(['handicapEvent' => $handicap], [
            'handicapEvent' => array_merge(['required'], self::handicapRules()),
        ])->validate();

        return $this->withLockedRegistration($registrationId, function (TournamentRegistration $registration, Tournament $tournament) use ($actor, $handicap) {
            $this->assertOpen($tournament);
            if ($registration->status !== 'CONFIRMED') {
                throw ValidationException::withMessages(['registration' => 'Cette inscription est annulée.']);
            }
            $before = $registration->handicap_event;
            $registration->update(['handicap_event' => $handicap, 'category' => self::category($handicap)]);
            AuditEvent::record($actor, 'registration.handicap', $registration, ['before' => $before, 'after' => $registration->handicap_event]);

            return $registration->load(['tournament', 'user', 'guest']);
        });
    }

    private function withLockedRegistration(string $id, callable $callback): TournamentRegistration
    {
        return DB::transaction(function () use ($id, $callback) {
            // Only a non-locking lookup before acquiring the tournament lock.
            $tournamentId = TournamentRegistration::whereKey($id)->value('tournament_id');
            abort_unless($tournamentId, 404, 'Ressource introuvable.');
            $tournament = Tournament::whereKey($tournamentId)->lockForUpdate()->first();
            abort_unless($tournament, 404, 'Ressource introuvable.');
            $registration = TournamentRegistration::whereKey($id)->lockForUpdate()->first();
            abort_unless($registration, 404, 'Ressource introuvable.');

            return $callback($registration, $tournament);
        }, 3);
    }

    private function assertOpen(Tournament $tournament): void
    {
        $tournament->assertNotArchived();
        if ($reason = $tournament->windowBlockReason()) {
            throw ValidationException::withMessages(['registration' => $reason]);
        }
    }
}
