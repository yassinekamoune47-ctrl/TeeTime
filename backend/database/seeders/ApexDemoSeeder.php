<?php

namespace Database\Seeders;

use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use App\Services\RegistrationService;
use App\Services\TestDataService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class ApexDemoSeeder extends Seeder
{
    // Local examples only; never call DatabaseSeeder from this standalone seeder.
    public const PASSWORD = 'ApexDemo-Local-2026!';

    public function run(TestDataService $tests): void
    {
        if (! app()->environment(['local', 'testing'])) {
            throw new \RuntimeException('Le jeu de démonstration APEX est réservé aux environnements local et testing.');
        }

        $adminPassword = getenv('APEX_DEMO_ADMIN_PASSWORD');
        $playerPassword = getenv('APEX_DEMO_PLAYER_PASSWORD');
        if (($adminPassword !== false || $playerPassword !== false)
            && (strlen((string) $adminPassword) < 16 || strlen((string) $playerPassword) < 16 || $adminPassword === $playerPassword)) {
            throw new \RuntimeException('Fournissez deux mots de passe distincts d’au moins 16 caractères pour la démonstration privée.');
        }

        DB::transaction(function () use ($tests, $adminPassword, $playerPassword) {
            $users = [];
            foreach ([
                ['admin', 'Admin', User::ROLE_ADMIN, null],
                ['player-nine', 'Nine', User::ROLE_PLAYER, 9.0],
                ['player-nine-one', 'Nine One', User::ROLE_PLAYER, 9.1],
                ['player-spare', 'Spare', User::ROLE_PLAYER, 12.5],
                ['player-amina', 'Amina', User::ROLE_PLAYER, 4.2],
                ['player-salma', 'Salma', User::ROLE_PLAYER, 8.5],
                ['player-ilias', 'Ilias', User::ROLE_PLAYER, 20.3],
            ] as [$slug, $lastName, $role, $handicap]) {
                $users[$slug] = User::firstOrCreate(['email' => 'apex-demo-'.$slug.'@example.test'], [
                    'name' => 'APEX Demo '.$lastName,
                    'first_name' => 'APEX Demo',
                    'last_name' => $lastName,
                    'password' => ($role === User::ROLE_ADMIN ? $adminPassword : $playerPassword) ?: self::PASSWORD,
                    'role' => $role,
                    'status' => 'ACTIVE',
                    'gender' => 'MALE',
                    'current_handicap' => $handicap,
                    'country_calling_code' => '+212',
                    'phone_number' => '600000000',
                ]);
            }
            $admin = $users['admin'];
            $guests = [];
            foreach ([['guest', 'Nadia', 9.1, '600000001'], ['guest-two', 'Lina', 7.4, '600000002']] as [$slug, $lastName, $handicap, $phone]) {
                $guest = Guest::firstOrCreate(['email' => 'apex-demo-'.$slug.'@example.test'], [
                    'first_name' => 'APEX Demo', 'last_name' => $lastName, 'gender' => 'FEMALE',
                    'current_handicap' => $handicap, 'phone_number' => $phone,
                ]);
                $guests[$slug] = $guest;
                if ($guest->wasRecentlyCreated) {
                    AuditEvent::record($admin, 'guest.create', $guest, ['demo' => true]);
                }
            }
            $club = Club::firstOrCreate(['name' => 'Club de démonstration APEX'], [
                'city' => 'Rabat', 'address' => 'Adresse fictive de démonstration',
            ]);
            $course = GolfCourse::firstOrCreate(['name' => 'Parcours de démonstration APEX', 'club_id' => $club->id], [
                'location' => 'Rabat', 'number_of_holes' => 18, 'price_per_player' => 250, 'is_active' => true,
            ]);

            $today = now()->toImmutable();
            foreach ([
                ['Open', Tournament::STATUS_INSCRIPTIONS_OUVERTES, 12, 250, 30, -1, 20, [$users['player-nine'], $users['player-nine-one'], $guests['guest']]],
                ['Full', Tournament::STATUS_INSCRIPTIONS_OUVERTES, 2, 300, 35, -1, 25, [$users['player-nine'], $users['player-nine-one']]],
                ['Inscriptions clôturées', Tournament::STATUS_INSCRIPTIONS_FERMEES, 16, 350, 10, -15, -1, [$users['player-salma']]],
                ['Terminé', Tournament::STATUS_TERMINE, 24, 400, -10, -30, -15, [$users['player-ilias'], $guests['guest-two']]],
                ['Brouillon', Tournament::STATUS_BROUILLON, 20, 200, 45, 10, 40, []],
            ] as [$label, $status, $capacity, $fee, $eventDay, $openingDay, $closingDay, $participants]) {
                $name = 'APEX Demo — '.$label;
                $tournament = Tournament::firstOrCreate(['name' => $name], [
                    'description' => 'Tournoi fictif pour la démonstration locale du MVP APEX Network.',
                    'location' => $course->location, 'course_name' => $course->name,
                    'club_id' => $club->id, 'golf_course_id' => $course->id,
                    'date' => $today->addDays($eventDay),
                    'ends_at' => $today->addDays($eventDay)->addHours(5),
                    'registration_opens_at' => $today->addDays($openingDay),
                    'registration_closes_at' => $today->addDays($closingDay),
                    'status' => $status,
                    'entry_fee' => $fee, 'max_participants' => $capacity,
                ]);
                // Never change or append registrations to pre-existing tournaments, even demo ones.
                // Re-running does not reset dates, passwords, handicaps, cancellations or history.
                if (! $tournament->wasRecentlyCreated) {
                    continue;
                }
                AuditEvent::record($admin, 'tournament.create', $tournament, ['demo' => true]);
                $tests->mark($admin, 'tournaments', $tournament->id, (object) $tournament->getAttributes());
                foreach ($participants as $participant) {
                    $isGuest = $participant instanceof Guest;
                    $key = ($isGuest ? 'guest:' : 'user:').$participant->id;
                    $handicap = $participant->getRawOriginal('current_handicap');
                    if (! RegistrationService::validHandicap($handicap) || (! $isGuest && ($participant->normalizedRole() !== User::ROLE_PLAYER || $participant->status !== 'ACTIVE'))) {
                        continue;
                    }
                    $registration = TournamentRegistration::firstOrCreate(['tournament_id' => $tournament->id, 'active_key' => $key], [
                        'user_id' => $isGuest ? null : $participant->id,
                        'guest_id' => $isGuest ? $participant->id : null,
                        'status' => 'CONFIRMED', 'origin' => $isGuest ? 'GUEST' : 'ADMIN',
                        'handicap_event' => $handicap, 'category' => RegistrationService::category($handicap),
                    ]);
                    if ($registration->wasRecentlyCreated) {
                        AuditEvent::record($admin, 'registration.manual_add', $registration, ['demo' => true, 'tournamentId' => (string) $tournament->id]);
                        $tests->mark($admin, 'registrations', $registration->id, (object) $registration->getAttributes());
                    }
                }
            }
        });
    }
}
