<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\ApexRegistrationController;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use Database\Seeders\ApexDemoSeeder;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class ApexRegistrationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $player;
    private User $other;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::getDriverName());
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $this->travelTo(\Carbon\Carbon::parse('2026-11-17T12:00:00Z'));
        $this->admin = $this->user('ADMIN_APEX', 'Admin', 9.0);
        $this->player = $this->user('PLAYER', 'Nine', 9.0);
        $this->other = $this->user('PLAYER', 'NineOne', 9.1);
    }

    private function user(string $role, string $name, ?float $handicap): User
    {
        return User::factory()->create([
            'name' => $name.' Player', 'first_name' => $name, 'last_name' => 'Player',
            'role' => $role, 'status' => 'ACTIVE', 'current_handicap' => $handicap,
            'gender' => 'MALE', 'password' => 'Local-Test-123!',
        ]);
    }

    private function tournament(array $overrides = []): Tournament
    {
        return Tournament::create(array_merge([
            'name' => 'APEX Test Open', 'date' => now()->addDays(10), 'location' => 'Rabat',
            'course_name' => 'Test Course', 'registration_opens_at' => now()->subDay(),
            'registration_closes_at' => now()->addDays(5), 'entry_fee' => 0,
            'max_participants' => 10, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
        ], $overrides));
    }

    private function payload(array $overrides = []): array
    {
        return array_merge([
            'name' => 'APEX Created', 'date' => now()->addDays(10)->toISOString(),
            'location' => 'Rabat', 'courseName' => 'Test Course', 'entryFee' => 0,
            'registrationOpensAt' => now()->subDay()->toISOString(),
            'registrationClosesAt' => now()->addDays(5)->toISOString(), 'maxParticipants' => 10,
        ], $overrides);
    }

    private function register(Tournament $tournament, ?User $player = null): string
    {
        return $this->actingAs($player ?? $this->player)->postJson("/api/tournaments/{$tournament->id}/registrations")
            ->assertCreated()->json('data.id');
    }

    public function test_admin_can_filter_accounts_and_read_both_registration_histories(): void
    {
        $this->other->update(['role' => 'ROLE_PLAYER']);
        $keeper = $this->user(User::ROLE_SCOREKEEPER, 'Marker', 8);
        $legacy = $this->user(User::ROLE_MANAGER, 'Legacy', null);
        $tournament = $this->tournament();
        $registration = $this->register($tournament);
        $unrelated = $this->register($tournament, $this->other);
        $competition = $this->tournament(['name' => 'Competition']);
        $entry = $competition->competitionEntries()->create([
            'user_id' => $this->player->id, 'reference' => (string) \Illuminate\Support\Str::ulid(),
            'status' => 'CANCELLED', 'handicap' => 9, 'category' => 'FIRST_SERIES',
        ]);
        $path = "/api/users/{$this->player->id}/registration-history";
        $this->getJson($path)->assertForbidden();
        $this->actingAs($keeper)->getJson($path)->assertForbidden();
        $this->actingAs($this->admin);
        $this->postJson('/api/users/all')->assertOk()->assertJsonFragment(['id' => (string) $legacy->id]);
        $this->postJson('/api/users/all', ['role' => 'ROLE_PLAYER'])->assertOk()->assertJsonCount(2, 'data');
        $this->postJson('/api/users/all', ['role' => 'SCOREKEEPER'])->assertOk()->assertJsonPath('data.0.id', (string) $keeper->id);
        $this->postJson('/api/users/all', ['role' => 'ADMIN'])->assertOk()->assertJsonPath('data.0.id', (string) $this->admin->id);
        $this->getJson($path)->assertOk()->assertJsonCount(2, 'data.data')
            ->assertJsonFragment(['id' => $entry->id, 'source' => 'competition', 'status' => 'CANCELLED'])
            ->assertJsonFragment(['id' => (int) $registration, 'source' => 'registration'])
            ->assertJsonMissing(['id' => (int) $unrelated]);
    }

    private function guestPayload(array $overrides = []): array
    {
        return array_merge(['firstName' => 'Guest', 'lastName' => 'APEX', 'gender' => 'FEMALE', 'currentHandicap' => 9.1, 'email' => 'private@example.test', 'phoneNumber' => '0611223344'], $overrides);
    }

    private function profilePayload(mixed $handicap): array
    {
        return ['firstName' => 'Nine', 'lastName' => 'Player', 'gender' => 'MALE', 'countryCallingCode' => '+212', 'phoneNumber' => '600000000', 'currentHandicap' => $handicap];
    }

    private function signupPayload(mixed $handicap): array
    {
        return $this->profilePayload($handicap) + ['email' => 'new@example.test', 'password' => 'Local-Test-123!'];
    }

    public function test_tournament_detail_recognizes_the_player_from_a_persisted_web_session(): void
    {
        $open = $this->tournament();
        $closed = $this->tournament(['registration_closes_at' => now()->subHour()]);
        $full = $this->tournament(['max_participants' => 1]);
        $full->registrations()->create([
            'user_id' => $this->other->id, 'status' => 'CONFIRMED', 'origin' => 'PLAYER',
            'handicap_event' => 9, 'category' => 'FIRST_SERIES', 'active_key' => 'user:'.$this->other->id,
        ]);
        $this->withHeader('Origin', 'http://localhost:5173')->withCredentials();
        $this->getJson('/api/tournaments/'.$open->id)->assertOk()->assertJsonPath('data.canRegister', false);
        $login = $this->postJson('/api/login', [
            'email' => $this->player->email, 'password' => 'Local-Test-123!',
        ])->assertOk();
        $cookie = $login->getCookie(config('session.cookie'), decrypt: false);
        $this->assertNotNull($cookie);
        app('auth')->forgetGuards();
        $this->withUnencryptedCookie($cookie->getName(), $cookie->getValue());

        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.id', (string) $this->player->id);
        $this->getJson('/api/tournaments/'.$open->id)->assertOk()->assertJsonPath('data.canRegister', true);
        $this->getJson('/api/tournaments/'.$closed->id)->assertOk()->assertJsonPath('data.canRegister', false);
        $this->getJson('/api/tournaments/'.$full->id)->assertOk()->assertJsonPath('data.canRegister', false);
        $this->postJson('/api/tournaments/'.$open->id.'/registrations')->assertCreated();
        $this->getJson('/api/tournaments/'.$open->id)->assertOk()->assertJsonPath('data.canRegister', false);
    }

    public function test_t01_signup_login_sanctum_and_untrusted_role(): void
    {
        $payload = $this->signupPayload(9.1) + ['role' => 'ADMIN_APEX', 'status' => 'SUSPENDED'];
        $this->postJson('/api/auth/sign-up', $payload)->assertCreated()->assertJsonPath('data.role', 'PLAYER')->assertJsonPath('data.status', 'ACTIVE');
        $this->postJson('/api/auth/logout')->assertOk();
        $login = $this->postJson('/api/login', ['email' => $payload['email'], 'password' => $payload['password']])->assertOk();
        $token = $login->json('token');
        $this->assertIsString($token);
        auth()->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.email', $payload['email']);
        $this->withToken($token)->postJson('/api/tournaments/'.$this->tournament()->id.'/registrations')->assertCreated();
    }

    public function test_t02_mvp_publication_and_draft_visibility(): void
    {
        $id = $this->actingAs($this->admin)->postJson('/api/tournaments', $this->payload(['status' => 'INSCRIPTIONS_OUVERTES']))
            ->assertCreated()->assertJsonPath('data.status', 'BROUILLON')->assertJsonPath('data.configurationIncomplete', false)->json('data.id');
        $this->actingAs($this->player)->getJson('/api/tournaments/'.$id)->assertNotFound();
        $this->postJson('/api/tournaments/public-search', ['q' => 'APEX Created'])->assertJsonCount(0, 'data');
        $this->actingAs($this->admin)->getJson('/api/tournaments/'.$id)->assertOk();
        foreach (['A_VENIR', 'INSCRIPTIONS_OUVERTES', 'INSCRIPTIONS_FERMEES', 'TERMINE', 'ARCHIVE'] as $status) {
            $this->actingAs($this->admin)->putJson('/api/tournaments', ['id' => $id, 'status' => $status])->assertOk()->assertJsonPath('data.status', $status);
        }
        $this->putJson('/api/tournaments', ['id' => $id, 'status' => 'BROUILLON'])->assertConflict();
        $this->assertDatabaseHas('audit_events', ['action' => 'tournament.archive', 'subject_id' => $id]);
    }

    public function test_tournament_creation_validates_future_dates_and_registration_order(): void
    {
        $this->actingAs($this->admin);
        foreach ([
            [['date' => now()->toISOString(), 'registrationClosesAt' => now()->subMinute()->toISOString()], 'date', 'La date du tournoi doit être dans le futur.'],
            [['registrationClosesAt' => now()->toISOString()], 'registrationClosesAt', 'La date de clôture des inscriptions doit être dans le futur.'],
            [['registrationClosesAt' => now()->subMinute()->toISOString()], 'registrationClosesAt', 'La date de clôture des inscriptions doit être dans le futur.'],
            [['registrationOpensAt' => now()->addDays(5)->toISOString()], 'registrationClosesAt', 'La fermeture doit être postérieure à l’ouverture.'],
            [['registrationClosesAt' => now()->addDays(11)->toISOString()], 'registrationClosesAt', 'La fermeture doit précéder ou coïncider avec le tournoi.'],
        ] as [$patch, $field, $message]) {
            $this->postJson('/api/tournaments', $this->payload($patch))->assertUnprocessable()
                ->assertJsonPath("errors.$field.0", $message);
        }
        $this->assertDatabaseCount('tournaments', 0);
        $this->postJson('/api/tournaments', $this->payload(['registrationClosesAt' => now()->addDays(10)->toISOString()]))
            ->assertCreated();
        $historical = $this->tournament([
            'date' => now()->subHour(), 'registration_closes_at' => now()->subHours(2),
        ]);
        $this->putJson('/api/tournaments', ['id' => $historical->id, 'name' => 'Tournoi historique'])->assertOk();
    }

    public function test_creation_requires_real_configuration_and_datetime(): void
    {
        foreach (['courseName', 'registrationOpensAt', 'registrationClosesAt'] as $field) {
            $payload = $this->payload();
            unset($payload[$field]);
            $this->actingAs($this->admin)->postJson('/api/tournaments', $payload)->assertUnprocessable()->assertJsonValidationErrors($field);
        }
        $this->postJson('/api/tournaments', $this->payload(['date' => '2026-11-30']))->assertUnprocessable();
        $this->postJson('/api/tournaments', $this->payload(['registrationClosesAt' => now()->addDays(20)->toISOString()]))->assertUnprocessable();
        $this->postJson('/api/tournaments', $this->payload(['registrationOpensAt' => now()->addDays(5)->toISOString()]))->assertUnprocessable();
        $this->assertDatabaseCount('tournaments', 0);
        $this->assertDatabaseCount('audit_events', 0);
    }

    public function test_t03_snapshot_dto_and_spoofed_fields_are_server_controlled(): void
    {
        $t = $this->tournament(['current_participants' => 999]);
        $data = $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations", [
            'userId' => $this->other->id, 'guestId' => 1, 'role' => 'ADMIN_APEX', 'origin' => 'ADMIN',
            'status' => 'CANCELLED', 'category' => 'SECOND_SERIES', 'handicapEvent' => 18, 'eligible' => true,
        ])->assertCreated()->assertJsonPath('data.userId', (string) $this->player->id)
            ->assertJsonPath('data.origin', 'PLAYER')->assertJsonPath('data.status', 'CONFIRMED')
            ->assertJsonPath('data.category', 'FIRST_SERIES')->assertJsonPath('data.handicapEvent', 9)
            ->assertJsonPath('data.canCancel', true)->assertJsonPath('data.canEditHandicap', false)->json('data');
        $this->assertSame(['id', 'participantName', 'handicapEvent', 'category', 'status', 'paymentStatus', 'paymentAmount', 'tournamentId', 'userId', 'guestId', 'origin', 'createdAt', 'cancelledAt', 'canCancel', 'canEditHandicap', 'tournament'], array_keys($data));
        $this->assertSame('NOT_REQUIRED', $data['paymentStatus']);
        $this->getJson('/api/tournaments/'.$t->id)->assertOk()->assertJsonPath('data.registeredCount', 1)
            ->assertJsonPath('data.remainingPlaces', 9)->assertJsonPath('data.canRegister', false);
        $this->assertDatabaseHas('registrations', ['active_key' => 'user:'.$this->player->id, 'handicap_event' => 9.0]);
        $this->assertDatabaseHas('audit_events', ['action' => 'registration.create', 'subject_id' => $data['id']]);
        $this->assertDatabaseCount('reservations', 0);
    }

    public function test_t04_duplicate_and_t05_capacity_are_rechecked(): void
    {
        $t = $this->tournament(['max_participants' => 1]);
        $this->register($t);
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertUnprocessable();
        $this->actingAs($this->other)->postJson("/api/tournaments/{$t->id}/registrations")->assertUnprocessable();
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id])->assertUnprocessable();
        $this->assertDatabaseCount('registrations', 1);
        $t->update(['max_participants' => 5]);
        $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations")->assertUnprocessable();
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->player->id])->assertUnprocessable();
    }

    public function test_null_capacity_is_unlimited_and_counts_never_use_legacy_counter(): void
    {
        $t = $this->tournament(['max_participants' => null, 'current_participants' => 100000]);
        $this->register($t);
        $this->register($t, $this->other);
        $this->getJson('/api/tournaments/'.$t->id)->assertOk()->assertJsonPath('data.maxParticipants', null)
            ->assertJsonPath('data.remainingPlaces', null)->assertJsonPath('data.registeredCount', 2);
    }

    public static function boundaries(): array
    {
        return [
            'before opening' => ['2026-11-17T11:59:59Z', 422],
            'at opening' => ['2026-11-17T12:00:00Z', 201],
            'before closing' => ['2026-11-17T12:59:59Z', 201],
            'at closing' => ['2026-11-17T13:00:00Z', 403],
            'after closing' => ['2026-11-17T13:00:01Z', 403],
        ];
    }

    #[DataProvider('boundaries')]
    public function test_t07_half_open_registration_window(string $now, int $expected): void
    {
        $t = $this->tournament(['registration_opens_at' => '2026-11-17 12:00:00', 'registration_closes_at' => '2026-11-17 13:00:00']);
        $this->travelTo(\Carbon\Carbon::parse($now));
        $this->actingAs($this->player)->getJson('/api/tournaments/'.$t->id)->assertJsonPath('data.canRegister', $expected === 201);
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertStatus($expected);
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id, 'reason' => 'Ajout exceptionnel'])
            ->assertStatus($expected === 403 ? 201 : $expected);
    }

    public function test_admin_can_add_late_participants_after_manual_closing(): void
    {
        $t = $this->tournament(['status' => 'INSCRIPTIONS_FERMEES', 'max_participants' => 3, 'entry_fee' => 0]);
        $url = "/api/admin/tournaments/{$t->id}/participants";
        $reason = 'Décision du comité';
        $guest = ['guest' => $this->guestPayload(), 'reason' => $reason];

        $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations")->assertForbidden();
        $this->postJson($url, $guest)->assertForbidden();
        $this->actingAs($this->admin)->postJson($url, ['userId' => $this->player->id])
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->postJson($url, ['userId' => $this->player->id, 'reason' => $reason])->assertCreated();
        $this->postJson($url, ['userId' => $this->player->id, 'reason' => $reason])->assertUnprocessable();
        $this->postJson($url, $guest)->assertCreated()->assertJsonPath('data.origin', 'GUEST');
        $this->postJson($url, $guest)->assertUnprocessable()->assertJsonValidationErrors('registration');
        $this->assertDatabaseCount('registrations', 2);
        $this->assertDatabaseCount('guests', 1);
        $this->assertSame('INSCRIPTIONS_FERMEES', $t->fresh()->status);
        $audit = $this->getJson('/api/admin/audit')->assertOk()->json('data');
        $events = array_values(array_filter($audit, fn ($row) => $row['action'] === 'registration.late_add'));
        $this->assertSame([$reason, $reason], array_column($events, 'reason'));
    }


    public function test_dashboard_metric_lists_return_the_corresponding_records(): void
    {
        $open = $this->tournament();
        $previous = $this->tournament(['name' => 'Previous event']);
        $confirmed = $this->register($open);
        $cancelled = $this->register($previous);
        $this->postJson('/api/registrations/'.$cancelled.'/cancel')->assertOk();
        $previous->update(['status' => Tournament::STATUS_INSCRIPTIONS_FERMEES]);

        $registrations = '/api/admin/tournaments/registrations';
        $this->getJson($registrations.'?status=CONFIRMED')->assertForbidden();
        $this->actingAs($this->admin);
        $this->postJson('/api/admin/guests', $this->guestPayload())->assertCreated();
        $metrics = $this->getJson('/api/dashboard/apex')->assertOk()->json('data');

        $this->postJson('/api/tournaments/search')->assertOk()->assertJsonCount($metrics['tournaments'], 'data');
        $this->postJson('/api/tournaments/search', ['status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES])
            ->assertOk()->assertJsonCount($metrics['openTournaments'], 'data')->assertJsonPath('data.0.id', (string) $open->id);
        $this->getJson($registrations.'?status=CONFIRMED')
            ->assertOk()->assertJsonCount($metrics['confirmedRegistrations'], 'data')->assertJsonPath('data.0.id', $confirmed);
        $this->getJson($registrations.'?status=CANCELLED')
            ->assertOk()->assertJsonCount($metrics['cancelledRegistrations'], 'data')->assertJsonPath('data.0.id', $cancelled);
        $this->getJson('/api/admin/players')->assertOk()->assertJsonCount($metrics['players'], 'data');
        $this->getJson('/api/admin/guests')->assertOk()->assertJsonCount($metrics['guests'], 'data');
        $this->getJson($registrations.'?status=CONFIRMED&page=1&size=1')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_t08_cancel_keeps_history_releases_capacity_and_allows_reregistration(): void
    {
        $t = $this->tournament(['max_participants' => 1]);
        $id = $this->register($t);
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertOk()->assertJsonPath('data.status', 'CANCELLED')->assertJsonPath('data.canCancel', false);
        $this->assertDatabaseHas('registrations', ['id' => $id, 'active_key' => null, 'cancelled_by' => $this->player->id]);
        $this->getJson('/api/tournaments/'.$t->id)->assertJsonPath('data.registeredCount', 0)->assertJsonPath('data.remainingPlaces', 1);
        $newId = $this->register($t);
        $this->assertNotSame($id, $newId);
        $this->getJson('/api/me/registrations')->assertOk()->assertJsonCount(2, 'data');
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertUnprocessable();
        $this->assertDatabaseCount('registrations', 2);
        $this->assertDatabaseHas('audit_events', ['action' => 'registration.cancel', 'actor_id' => $this->player->id]);
    }

    public function test_t09_nine_and_nine_point_one_categories_and_profile_snapshot_independence(): void
    {
        $t = $this->tournament();
        $first = $this->register($t);
        $second = $this->register($t, $this->other);
        $this->assertDatabaseHas('registrations', ['id' => $first, 'category' => 'FIRST_SERIES', 'handicap_event' => 9]);
        $this->assertDatabaseHas('registrations', ['id' => $second, 'category' => 'SECOND_SERIES', 'handicap_event' => 9.1]);
        $this->actingAs($this->player)->patchJson('/api/users/updateMyData', $this->profilePayload(12.5))->assertOk();
        $this->assertSame('9.0', TournamentRegistration::find($first)->handicap_event);
        $this->actingAs($this->admin)->patchJson('/api/admin/players/'.$this->player->id, ['currentHandicap' => 15])->assertOk();
        $this->assertSame('9.0', TournamentRegistration::find($first)->handicap_event);
        $this->patchJson('/api/admin/registrations/'.$first, ['handicapEvent' => 9.1])->assertOk()->assertJsonPath('data.category', 'SECOND_SERIES');
        $this->assertSame('15.0', $this->player->fresh()->current_handicap);
        $this->patchJson('/api/admin/registrations/'.$first, ['handicapEvent' => 9])->assertOk()->assertJsonPath('data.category', 'FIRST_SERIES');
        $this->assertDatabaseHas('audit_events', ['action' => 'registration.handicap', 'subject_id' => $first]);
    }

    public function test_admin_can_update_and_suspend_a_player_without_changing_existing_registrations(): void
    {
        $registration = TournamentRegistration::findOrFail($this->register($this->tournament()));
        $original = $registration->getAttributes();
        $next = $this->tournament();
        $url = '/api/admin/players/'.$this->player->id;
        $profile = [
            'firstName' => 'Nadia', 'lastName' => 'Amrani', 'phoneNumber' => '0611223344', 'gender' => 'FEMALE',
        ];

        $this->actingAs($this->player)->patchJson($url, $profile)->assertForbidden();
        $this->actingAs($this->admin)->patchJson($url, $profile + ['email' => null])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->patchJson($url, ['phoneNumber' => 'invalide'])->assertUnprocessable()->assertJsonValidationErrors('phoneNumber');
        $this->patchJson($url, $profile + ['currentHandicap' => 13.2])->assertOk()
            ->assertJsonPath('data.firstName', 'Nadia')->assertJsonPath('data.lastName', 'Amrani')
            ->assertJsonPath('data.phoneNumber', '0611223344')->assertJsonPath('data.gender', 'FEMALE')
            ->assertJsonPath('data.email', $this->player->email)->assertJsonPath('data.currentHandicap', 13.2);
        $this->assertSame('Nadia Amrani', $this->player->fresh()->name);

        $statusUrl = '/api/users/change-status';
        $this->patchJson($statusUrl, ['userId' => $this->player->id, 'status' => 'SUSPENDED'])->assertOk();
        $this->actingAs($this->player->fresh())->postJson("/api/tournaments/{$next->id}/registrations")
            ->assertForbidden()->assertJsonPath('code', 'ACCOUNT_SUSPENDED');
        $this->assertSame($original, $registration->fresh()->getAttributes());
        $this->actingAs($this->admin)->patchJson($statusUrl, ['userId' => $this->player->id, 'status' => 'ACTIVE'])->assertOk();
        $this->register($next, $this->player->fresh());
        $this->assertSame($original, $registration->fresh()->getAttributes());

        $events = AuditEvent::where('subject_type', 'users')->where('subject_id', $this->player->id)
            ->orderBy('id')->get()->keyBy('action');
        $this->assertSame(['player.profile', 'player.handicap', 'user.suspend', 'user.reactivate'], $events->keys()->all());
        $this->assertSame([
            'before' => ['firstName' => 'Nine', 'lastName' => 'Player', 'phoneNumber' => $this->player->phone_number, 'gender' => 'MALE'],
            'after' => $profile,
        ], $events['player.profile']->metadata);
        $this->assertSame(['before' => '9.0', 'after' => '13.2'], $events['player.handicap']->metadata);
        $this->assertSame(['before' => 'ACTIVE', 'after' => 'SUSPENDED'], $events['user.suspend']->metadata);
        $this->assertSame(['before' => 'SUSPENDED', 'after' => 'ACTIVE'], $events['user.reactivate']->metadata);
        foreach ($events as $event) {
            $this->assertEquals($this->admin->id, $event->actor_id);
            $this->assertTrue($event->created_at->equalTo(now()));
        }
    }

    public static function invalidHandicaps(): array
    {
        return [['9.09'], ['9.10'], ['18.01'], [-0.1], [18.1], ['1e1'], [true], [null], [['value' => 9]]];
    }

    #[DataProvider('invalidHandicaps')]
    public function test_handicap_precision_rejected_before_every_cast(mixed $value): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $this->actingAs($this->admin)->patchJson('/api/admin/registrations/'.$id, ['handicapEvent' => $value])->assertUnprocessable();
        $this->patchJson('/api/admin/players/'.$this->player->id, ['currentHandicap' => $value])->assertUnprocessable();
        $this->postJson('/api/admin/guests', $this->guestPayload(['currentHandicap' => $value]))->assertUnprocessable();
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id, 'handicapEvent' => $value])->assertUnprocessable();
        $this->actingAs($this->player)->patchJson('/api/users/updateMyData', $this->profilePayload($value))->assertUnprocessable();
        $this->postJson('/api/auth/sign-up', $this->signupPayload($value))->assertUnprocessable();
        $this->assertSame('9.0', $this->player->fresh()->current_handicap);
        $this->assertSame('9.0', TournamentRegistration::find($id)->handicap_event);
    }

    public function test_license_only_null_handicap_requires_completion_and_never_defaults_to_zero(): void
    {
        $this->player->update(['current_handicap' => null, 'frmgl_license_number' => 'FRMG-ONLY']);
        $t = $this->tournament();
        $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations", ['handicapEvent' => 0])
            ->assertUnprocessable()->assertJsonValidationErrors('currentHandicap');
        $this->getJson('/api/tournaments/'.$t->id)->assertJsonPath('data.canRegister', false);
        $this->assertDatabaseCount('registrations', 0);
        $this->patchJson('/api/users/updateMyData', $this->profilePayload(0))->assertOk();
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertCreated()->assertJsonPath('data.handicapEvent', 0);
    }

    public function test_t10_admin_adds_players_existing_guests_and_inline_guests(): void
    {
        $t = $this->tournament();
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->player->id])
            ->assertCreated()->assertJsonPath('data.origin', 'ADMIN');
        $guestId = $this->postJson('/api/admin/guests', $this->guestPayload())->assertCreated()->json('data.id');
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['guestId' => $guestId, 'handicapEvent' => 9])
            ->assertCreated()->assertJsonPath('data.origin', 'GUEST')->assertJsonPath('data.userId', null)->assertJsonPath('data.category', 'FIRST_SERIES');
        $this->assertSame('9.1', Guest::find($guestId)->current_handicap);
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['guest' => $this->guestPayload(['firstName' => 'Inline', 'email' => 'inline@example.com'])])
            ->assertCreated()->assertJsonPath('data.origin', 'GUEST');
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['guestId' => $guestId])->assertUnprocessable();
        $this->getJson('/api/admin/players?q=Nine')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/admin/guests?q=Inline')->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('registrations', 3);
        $this->assertDatabaseHas('audit_events', ['action' => 'registration.manual_add']);
        $this->assertDatabaseHas('audit_events', ['action' => 'guest.create']);
    }

    public function test_manual_add_requires_exactly_one_eligible_identity_and_rolls_back_guest_on_failure(): void
    {
        $t = $this->tournament(['max_participants' => 1]);
        $this->actingAs($this->admin);
        foreach ([[], ['userId' => $this->player->id, 'guest' => $this->guestPayload()], ['userId' => $this->admin->id], ['userId' => 99999], ['guestId' => 99999]] as $payload) {
            $this->postJson("/api/admin/tournaments/{$t->id}/participants", $payload)->assertUnprocessable();
        }
        $this->player->update(['status' => 'SUSPENDED']);
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->player->id])->assertUnprocessable();
        $this->register($t, $this->other);
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['guest' => $this->guestPayload()])->assertUnprocessable();
        $this->assertDatabaseCount('guests', 0);
    }

    public function test_t11_unauthenticated_and_non_admin_roles_cannot_access_admin_or_participant_pii(): void
    {
        $t = $this->tournament();
        $this->getJson("/api/tournaments/{$t->id}/participants")->assertUnauthorized();
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertUnauthorized();
        $this->getJson('/api/admin/players')->assertUnauthorized();
        $id = $this->register($t);
        foreach ([$this->player, $this->user('MANAGER', 'Manager', 9)] as $actor) {
            $this->actingAs($actor);
            $this->postJson('/api/users/all')->assertForbidden();
            $this->getJson('/api/admin/players')->assertForbidden();
            $this->getJson('/api/admin/guests')->assertForbidden();
            $this->getJson('/api/dashboard/apex')->assertForbidden();
            $this->getJson("/api/admin/tournaments/{$t->id}/registrations")->assertForbidden();
            $this->getJson("/api/admin/tournaments/{$t->id}/participants.csv")->assertForbidden();
            $this->postJson('/api/admin/guests', $this->guestPayload())->assertForbidden();
            $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id])->assertForbidden();
            $this->patchJson('/api/admin/registrations/'.$id, ['handicapEvent' => 0])->assertForbidden();
            $this->patchJson('/api/admin/players/'.$this->other->id, ['currentHandicap' => 0])->assertForbidden();
            if ($actor->role !== 'PLAYER') {
                $this->getJson("/api/tournaments/{$t->id}/participants")->assertForbidden();
                $this->postJson('/api/registrations/'.$id.'/cancel')->assertForbidden();
                $this->postJson("/api/tournaments/{$t->id}/registrations")->assertForbidden();
            }
        }
        foreach ([$this->admin, $this->user('ADMIN', 'Platform', 9)] as $actor) {
            $this->actingAs($actor);
            $this->postJson('/api/users/all', ['role' => 'ADMIN'])->assertOk()->assertJsonCount(2, 'data');
            $this->getJson('/api/admin/players')->assertOk();
            $this->getJson('/api/admin/guests')->assertOk();
            $this->getJson("/api/admin/tournaments/{$t->id}/registrations")->assertOk();
            $this->getJson("/api/admin/tournaments/{$t->id}/participants.csv")->assertOk();
        }

        $this->player->update(['status' => 'SUSPENDED']);
        $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations")->assertForbidden();
    }

    public function test_participant_lists_are_published_only_and_strictly_limited_and_history_is_owned(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $draft = $this->tournament(['status' => 'BROUILLON']);
        $this->actingAs($this->other)->getJson('/api/me/registrations')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertNotFound();
        $dto = $this->getJson("/api/tournaments/{$t->id}/participants")->assertOk()->json('data.0');
        $this->assertSame(['id', 'participantName', 'handicapEvent', 'category', 'status'], array_keys($dto));
        $this->getJson("/api/tournaments/{$draft->id}/participants")->assertNotFound();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'status' => 'CONFIRMED']);
    }

    public static function closedStatuses(): array
    {
        return array_map(fn ($status) => [$status], ['BROUILLON', 'A_VENIR', 'INSCRIPTIONS_FERMEES', 'AVANT_TOURNOI', 'EN_DIRECT', 'TERMINE', 'RESULTATS_PUBLIES']);
    }

    public function test_my_registration_history_exposes_owned_cover_and_excludes_guest_and_other_players(): void
    {
        $tournament = $this->tournament(['image_url' => '/storage/tournaments/cover.jpg']);
        $own = $this->register($tournament);
        $this->register($tournament, $this->other);
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$tournament->id}/participants", [
            'guest' => $this->guestPayload(),
        ])->assertCreated();
        $this->actingAs($this->player)->getJson('/api/me/registrations')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $own)->assertJsonPath('data.0.tournament.imageUrl', '/storage/tournaments/cover.jpg');
        auth()->forgetGuards();
        $this->getJson('/api/me/registrations')->assertUnauthorized();
    }

    #[DataProvider('closedStatuses')]
    public function test_closed_or_unpublished_tournaments_refuse_registration_and_edits_but_admin_can_cancel(string $status): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $t->update(['status' => $status]);
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertUnprocessable();
        $this->actingAs($this->other)->postJson("/api/tournaments/{$t->id}/registrations")
            ->assertStatus($status === 'INSCRIPTIONS_FERMEES' ? 403 : 422);
        $this->actingAs($this->admin)->patchJson('/api/admin/registrations/'.$id, ['handicapEvent' => 9.1])->assertUnprocessable();
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id])->assertUnprocessable();
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertOk();
        $this->assertDatabaseCount('registrations', 1);
    }

    public function test_archived_tournament_and_registrations_are_read_only_and_exportable(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $this->actingAs($this->admin)->putJson('/api/tournaments', ['id' => $t->id, 'status' => 'ARCHIVE'])->assertOk();
        $before = $t->fresh()->getAttributes();
        $registration = TournamentRegistration::findOrFail($id)->getAttributes();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'name' => 'Modification interdite'])
            ->assertConflict()->assertJsonPath('message', Tournament::ARCHIVED_MESSAGE);
        $this->putJson('/api/tournaments', ['id' => $t->id, 'status' => 'INSCRIPTIONS_OUVERTES'])->assertConflict();
        $this->patchJson('/api/admin/registrations/'.$id, ['handicapEvent' => 9.1])->assertConflict();
        $this->postJson("/api/admin/tournaments/{$t->id}/participants", ['userId' => $this->other->id])->assertConflict();
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertConflict();
        $this->actingAs($this->player)->postJson('/api/registrations/'.$id.'/cancel')->assertConflict();
        $this->actingAs($this->admin)->getJson("/api/tournaments/{$t->id}")->assertOk()->assertJsonPath('data.status', 'ARCHIVE');
        $this->getJson("/api/admin/tournaments/{$t->id}/registrations")->assertOk()
            ->assertJsonPath('data.0.canCancel', false)->assertJsonPath('data.0.canEditHandicap', false);
        $csv = $this->get("/api/admin/tournaments/{$t->id}/participants.csv")->assertOk()->streamedContent();
        $this->assertStringContainsString('Nine Player', $csv);
        $this->assertStringContainsString($t->name, $csv);
        $participantUrl = "/api/admin/players/{$this->player->id}";
        $participantToken = $this->getJson($participantUrl.'/deletion-preview')->assertOk()
            ->assertJsonPath('data.blockers.0', \App\Services\ParticipantDeletionService::HISTORY_BLOCKER)->json('data.token');
        $this->deleteJson($participantUrl, ['confirmed' => true, 'token' => $participantToken])->assertConflict();
        $this->postJson('/api/admin/test-data/markers', ['type' => 'registrations', 'id' => $id, 'confirmedTest' => true])
            ->assertCreated();
        $marker = DB::table('test_data_markers')->where(['type' => 'registrations', 'record_id' => $id])->value('id');
        $plan = $this->postJson('/api/admin/test-data/preview', ['markers' => [$marker]])->assertOk()
            ->assertJsonPath('data.blockers.0', Tournament::ARCHIVED_MESSAGE)->json('data');
        $this->deleteJson('/api/admin/test-data', ['markers' => [$marker], 'confirmed' => true, 'token' => $plan['token']])->assertConflict();
        $empty = $this->tournament(['status' => 'ARCHIVE']);
        $url = "/api/tournaments/{$empty->id}";
        $token = $this->getJson($url.'/deletion-preview')->assertOk()
            ->assertJsonPath('data.blockers.0', Tournament::ARCHIVED_MESSAGE)->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertConflict();
        $this->assertSame($before, $t->fresh()->getAttributes());
        $this->assertSame($registration, TournamentRegistration::findOrFail($id)->getAttributes());
    }

    public function test_cancellation_and_handicap_edit_at_time_closure_are_rejected_even_if_status_still_open(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $this->travelTo($t->registration_closes_at);
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertUnprocessable();
        $this->actingAs($this->admin)->patchJson('/api/admin/registrations/'.$id, ['handicapEvent' => 9.1])->assertUnprocessable();
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertOk();
    }

    public function test_legacy_missing_windows_stay_null_and_block_registration_until_corrected(): void
    {
        $t = $this->tournament(['course_name' => null, 'registration_opens_at' => null, 'registration_closes_at' => null]);
        $this->actingAs($this->player)->getJson('/api/tournaments/'.$t->id)->assertJsonPath('data.configurationIncomplete', true)
            ->assertJsonCount(3, 'data.configurationIssues')
            ->assertJsonPath('data.configurationIssues.0', 'Renseignez le parcours.')
            ->assertJsonPath('data.registrationOpensAt', null)->assertJsonPath('data.registrationClosesAt', null)->assertJsonPath('data.canRegister', false);
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertUnprocessable();
        $this->actingAs($this->admin)->putJson('/api/tournaments', ['id' => $t->id, 'name' => 'Legacy edited'])->assertOk();
        $this->assertNull($t->fresh()->registration_opens_at);
        $draft = $this->tournament(['status' => 'BROUILLON', 'registration_opens_at' => null, 'registration_closes_at' => null]);
        $this->putJson('/api/tournaments', ['id' => $draft->id, 'status' => 'A_VENIR'])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $draft->id, 'status' => 'INSCRIPTIONS_OUVERTES'])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'courseName' => 'Corrected', 'registrationOpensAt' => now()->subDay()->toISOString(), 'registrationClosesAt' => now()->addDay()->toISOString()])->assertOk();
        $this->register($t);
    }

    public function test_linked_venue_is_validated_and_shared_by_public_and_admin_apis(): void
    {
        $club = Club::create(['name' => 'Club A', 'city' => 'Rabat', 'address' => 'Rabat', 'status' => 'ACTIVE']);
        $otherClub = Club::create(['name' => 'Club B', 'city' => 'Rabat', 'address' => 'Rabat', 'status' => 'ACTIVE']);
        $course = GolfCourse::create(['club_id' => $club->id, 'name' => 'Parcours A', 'location' => 'Rabat', 'is_active' => true]);
        $payload = $this->payload(['clubId' => $otherClub->id, 'courseId' => $course->id, 'maxParticipants' => null]);
        unset($payload['courseName']);

        $this->actingAs($this->admin)->postJson('/api/tournaments', $payload)
            ->assertUnprocessable()->assertJsonValidationErrors('courseId');
        $payload['clubId'] = $club->id;
        $id = $this->postJson('/api/tournaments', $payload)->assertCreated()->json('data.id');
        $this->assertDatabaseHas('tournaments', ['id' => $id, 'club_id' => $club->id, 'golf_course_id' => $course->id]);
        $this->putJson('/api/tournaments', ['id' => $id, 'status' => 'INSCRIPTIONS_OUVERTES'])->assertOk();

        // The relation is sufficient, including when the old text field is absent.
        Tournament::findOrFail($id)->update(['course_name' => null]);
        $this->actingAs($this->player)->postJson('/api/tournaments/public-search', ['view' => 'open'])
            ->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.canRegister', true);
        $this->postJson("/api/tournaments/{$id}/registrations")->assertCreated();
        $this->assertDatabaseHas('registrations', ['tournament_id' => $id, 'user_id' => $this->player->id, 'status' => 'CONFIRMED']);
        $this->getJson("/api/tournaments/{$id}")->assertJsonPath('data.courseName', $course->name)
            ->assertJsonPath('data.registeredCount', 1)->assertJsonPath('data.remainingPlaces', null);
        $this->actingAs($this->admin)->postJson('/api/tournaments/search', [])->assertJsonPath('data.0.courseName', $course->name)
            ->assertJsonPath('data.0.registeredCount', 1)->assertJsonPath('data.0.catalogStatus', 'INSCRIPTIONS_OUVERTES');

        $course->update(['is_active' => false]);
        $this->actingAs($this->other)->getJson("/api/tournaments/{$id}")
            ->assertJsonPath('data.configurationIssues.0', 'Sélectionnez un parcours actif appartenant au club.');
        $this->postJson("/api/tournaments/{$id}/registrations")->assertUnprocessable();
    }

    public function test_partial_updates_validate_merged_state_and_capacity_cannot_drop_below_confirmed_count(): void
    {
        $t = $this->tournament();
        $this->register($t);
        $this->register($t, $this->other);
        $this->actingAs($this->admin)->putJson('/api/tournaments', ['id' => $t->id, 'registrationClosesAt' => now()->subDays(2)->toISOString()])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'date' => now()->addDay()->toISOString()])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'registrationOpensAt' => now()->addDays(6)->toISOString()])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'maxParticipants' => 1])->assertUnprocessable();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'maxParticipants' => 2])->assertOk();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'maxParticipants' => null])->assertOk()->assertJsonPath('data.maxParticipants', null);
        $this->putJson('/api/tournaments', ['id' => $t->id, 'name' => 'Partial edit'])->assertOk();
        $this->assertSame('Test Course', $t->fresh()->course_name);
    }

    public function test_delete_requires_confirmation_and_archiving_retains_history(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $this->actingAs($this->admin)->deleteJson('/api/tournaments/'.$t->id)->assertUnprocessable();
        $protectedUrl = '/api/tournaments/'.$t->id;
        $token = $this->getJson($protectedUrl.'/deletion-preview')->assertOk()->assertJsonCount(1, 'data.blockers')->json('data.token');
        $this->deleteJson($protectedUrl, ['confirmed' => true, 'token' => $token])->assertConflict();
        $this->postJson('/api/registrations/'.$id.'/cancel')->assertOk();
        $token = $this->getJson($protectedUrl.'/deletion-preview')->assertOk()->json('data.token');
        $this->deleteJson($protectedUrl, ['confirmed' => true, 'token' => $token])->assertConflict();
        $this->putJson('/api/tournaments', ['id' => $t->id, 'status' => 'ARCHIVE'])->assertOk();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'status' => 'CANCELLED']);
        $empty = $this->tournament();
        $url = '/api/tournaments/'.$empty->id;
        $token = $this->getJson($url.'/deletion-preview')->assertOk()->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertOk();
        $this->assertDatabaseHas('audit_events', ['action' => 'tournament.delete', 'subject_id' => (string) $empty->id]);
    }

    public function test_csv_export_is_filtered_utf8_semicolon_and_formula_safe_without_contacts(): void
    {
        $t = $this->tournament();
        $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['guest' => $this->guestPayload(['firstName' => '=HYPERLINK("bad")'])])->assertCreated();
        $this->register($t);
        $response = $this->actingAs($this->admin)->get("/api/admin/tournaments/{$t->id}/participants.csv?category=SECOND_SERIES&status=CONFIRMED&q=HYPERLINK")->assertOk();
        $csv = $response->streamedContent();
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertStringContainsString(';', $csv);
        $this->assertStringContainsString("'=HYPERLINK", $csv);
        $this->assertStringNotContainsString('private@example.test', $csv);
        $this->assertStringNotContainsString('0611223344', $csv);
        $this->assertStringNotContainsString('Nine Player', $csv);
        foreach (["=SUM(1)", '+1', '-1', '@SUM(1)', "\t=1", '  =1', "\n+1", "\u{00A0}@x"] as $value) {
            $this->assertStringStartsWith("'", ApexRegistrationController::safeCsvCell($value));
        }
        $this->assertSame('Normal', ApexRegistrationController::safeCsvCell('Normal'));
    }

    public function test_lists_filters_pagination_and_dashboard_are_validated(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $this->register($t, $this->other);
        $this->actingAs($this->admin)->postJson('/api/registrations/'.$id.'/cancel')->assertOk();
        $this->getJson("/api/admin/tournaments/{$t->id}/registrations?category=SECOND_SERIES&status=CONFIRMED&q=NineOne")->assertOk()->assertJsonCount(1, 'data');
        $this->getJson("/api/admin/tournaments/{$t->id}/registrations?size=1&page=1")->assertOk()->assertJsonCount(1, 'data');
        foreach (['size=0', 'limit=101', 'page=-1', 'category=WRONG', 'status=WRONG', 'q[]=x'] as $query) {
            $this->getJson("/api/admin/tournaments/{$t->id}/registrations?".$query)->assertUnprocessable();
        }
        $this->getJson('/api/admin/players?limit=101')->assertUnprocessable();
        $this->getJson('/api/admin/guests?page=-1')->assertUnprocessable();
        $this->getJson('/api/dashboard/apex')->assertOk()->assertJsonPath('data.tournaments', 1)
            ->assertJsonPath('data.openTournaments', 1)->assertJsonPath('data.confirmedRegistrations', 1)
            ->assertJsonPath('data.cancelledRegistrations', 1)->assertJsonPath('data.players', 2)->assertJsonPath('data.guests', 0)->assertJsonCount(2, 'data.recentRegistrations');
    }

    public function test_filtered_participant_pages_and_csv_cover_more_than_fifty_rows(): void
    {
        $tournament = $this->tournament(['max_participants' => 60]);
        foreach (range(1, 51) as $number) {
            $guest = Guest::create([
                'first_name' => 'Pagination',
                'last_name' => 'Guest '.$number,
                'gender' => 'FEMALE',
                'current_handicap' => 9.1,
            ]);
            $tournament->registrations()->create([
                'guest_id' => $guest->id,
                'active_key' => 'guest:'.$guest->id,
                'status' => 'CONFIRMED',
                'origin' => 'GUEST',
                'category' => 'SECOND_SERIES',
                'handicap_event' => 9.1,
            ]);
        }
        $this->register($tournament);

        $base = "/api/admin/tournaments/{$tournament->id}";
        $filters = 'q=Pagination&category=SECOND_SERIES&status=CONFIRMED';
        $this->actingAs($this->admin)->getJson("{$base}/registrations?{$filters}&page=0&size=50")
            ->assertOk()->assertJsonCount(50, 'data');
        $this->getJson("{$base}/registrations?{$filters}&page=1&size=50")
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.participantName', 'Pagination Guest 1');
        $this->getJson('/api/admin/guests?q=Pagination&page=1&size=50')
            ->assertOk()->assertJsonCount(1, 'data');

        $csv = $this->get("{$base}/participants.csv?{$filters}")->assertOk()->streamedContent();
        $this->assertSame(51, substr_count($csv, 'Pagination Guest'));
        $this->assertStringNotContainsString('Nine Player', $csv);
    }

    public function test_public_search_views_sort_ascending_and_dates_include_timezone(): void
    {
        $later = $this->tournament(['name' => 'Later', 'date' => now()->addDays(20)]);
        $earlier = $this->tournament(['name' => 'Earlier']);
        $this->tournament(['name' => 'Finished', 'status' => 'TERMINE']);
        $this->tournament(['name' => 'Draft', 'status' => 'BROUILLON']);
        $data = $this->postJson('/api/tournaments/public-search', ['view' => 'open'])->assertOk()->json('data');
        $this->assertSame([(string) $earlier->id, (string) $later->id], array_column($data, 'id'));
        $this->assertStringEndsWith('Z', $data[0]['date']);
        $this->getJson('/api/tournaments/public-search?view=open&size=1&page=0')
            ->assertOk()->assertJsonPath('data.0.id', (string) $earlier->id)->assertJsonPath('hasMore', true);
        $this->getJson('/api/tournaments/public-search?view=open&size=1&page=1')
            ->assertOk()->assertJsonPath('data.0.id', (string) $later->id)->assertJsonPath('hasMore', false);
        $this->getJson('/api/tournaments/public-search?view=open&size=1&page=2')
            ->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('hasMore', false);
        $this->getJson('/api/tournaments/public-search?size=0')->assertUnprocessable();
        $this->postJson('/api/tournaments/public-search', ['view' => 'upcoming'])->assertJsonCount(2, 'data');
        $this->postJson('/api/tournaments/public-search', ['view' => 'finished'])->assertJsonCount(1, 'data');
        foreach ([['view' => 'all'], ['size' => 1000], ['page' => -1], ['q' => []], ['status' => 'wrong']] as $filter) {
            $this->postJson('/api/tournaments/public-search', $filter)->assertUnprocessable();
        }
    }

    public function test_database_enforces_exactly_one_identity_and_restricts_history_deletion(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $guest = Guest::create(['first_name' => 'A', 'last_name' => 'B', 'gender' => 'FEMALE', 'current_handicap' => 9]);
        foreach ([['user_id' => null], ['guest_id' => $guest->id]] as $attributes) {
            try {
                DB::table('registrations')->where('id', $id)->update($attributes);
                $this->fail('Database accepted an invalid participant identity.');
            } catch (QueryException $exception) {
                $this->assertStringContainsString('registration_identity', $exception->getMessage());
            }
        }
        foreach ([fn () => $t->delete(), fn () => $this->player->delete()] as $delete) {
            try {
                $delete();
                $this->fail('Database deleted history through a foreign key.');
            } catch (QueryException $exception) {
                $this->assertStringContainsString('FOREIGN KEY', $exception->getMessage());
            }
        }
        $this->assertDatabaseHas('registrations', ['id' => $id, 'user_id' => $this->player->id]);
    }

    public function test_database_active_key_uniqueness_is_a_second_line_of_defence(): void
    {
        $t = $this->tournament();
        $id = $this->register($t);
        $data = TournamentRegistration::find($id)->getAttributes();
        unset($data['id']);
        $this->expectException(QueryException::class);
        DB::table('registrations')->insert($data);
    }

    public function test_login_signup_and_registration_mutations_are_rate_limited(): void
    {
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/login', ['email' => 'missing@example.test', 'password' => 'wrong'])->assertUnauthorized();
        }
        $this->postJson('/api/login', ['email' => 'missing@example.test', 'password' => 'wrong'])->assertStatus(429);
        for ($i = 0; $i < 10; $i++) {
            $this->postJson('/api/auth/sign-up', [])->assertUnprocessable();
        }
        $this->postJson('/api/auth/sign-up', [])->assertStatus(429);
        $t = $this->tournament(['status' => 'BROUILLON']);
        for ($i = 0; $i < 30; $i++) {
            $this->actingAs($this->player)->postJson("/api/tournaments/{$t->id}/registrations")->assertUnprocessable();
        }
        $this->postJson("/api/tournaments/{$t->id}/registrations")->assertStatus(429);
    }

    public function test_reopening_before_the_deadline_preserves_registrations_and_records_the_actor_and_time(): void
    {
        $tournament = $this->tournament(['registration_closes_at' => now()->addSecond()]);
        $this->register($tournament);
        $cancelled = $this->register($tournament, $this->other);
        $this->postJson("/api/registrations/{$cancelled}/cancel")->assertOk();
        $payload = ['id' => $tournament->id, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES];
        $this->actingAs($this->admin)->putJson('/api/tournaments', [
            'id' => $tournament->id, 'status' => Tournament::STATUS_INSCRIPTIONS_FERMEES,
        ])->assertOk()->assertJsonFragment(['nextStatuses' => [
            Tournament::STATUS_INSCRIPTIONS_OUVERTES,
            Tournament::STATUS_TERMINE,
            Tournament::STATUS_AVANT_TOURNOI,
            Tournament::STATUS_ARCHIVE,
        ]]);
        $before = $tournament->registrations()->orderBy('id')->get()->map->getAttributes()->all();

        $this->actingAs($this->other)->putJson('/api/tournaments', $payload)->assertForbidden();
        $this->actingAs($this->admin)->putJson('/api/tournaments', $payload)
            ->assertOk()->assertJsonPath('data.status', Tournament::STATUS_INSCRIPTIONS_OUVERTES)
            ->assertJsonPath('data.registrationOpen', true)->assertJsonPath('data.registeredCount', 1);
        $this->putJson('/api/tournaments', $payload)->assertOk();
        $this->assertSame($before, $tournament->registrations()->orderBy('id')->get()->map->getAttributes()->all());

        $audit = AuditEvent::where('action', 'tournament.reopen_registrations')->sole();
        $this->assertSame($this->admin->id, $audit->actor_id);
        $this->assertSame('tournaments', $audit->subject_type);
        $this->assertSame((string) $tournament->id, (string) $audit->subject_id);
        $this->assertTrue($audit->created_at->equalTo(now()));
        $this->assertSame(Tournament::STATUS_INSCRIPTIONS_FERMEES, $audit->metadata['fromStatus']);
        $this->assertSame(Tournament::STATUS_INSCRIPTIONS_OUVERTES, $audit->metadata['toStatus']);
        $this->register($tournament, $this->other);
    }

    public function test_closing_and_reclosing_freeze_the_current_handicap_and_series(): void
    {
        $tournament = $this->tournament();
        $this->player->update(['current_handicap' => 9.1]);
        $id = $this->register($tournament);
        $profileUrl = '/api/users/updateMyData';
        $closed = ['id' => $tournament->id, 'status' => Tournament::STATUS_INSCRIPTIONS_FERMEES];

        $this->patchJson($profileUrl, $this->profilePayload(9))->assertOk();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'handicap_event' => 9.1, 'category' => 'SECOND_SERIES']);
        $this->actingAs($this->admin)->putJson('/api/tournaments', $closed)->assertOk();
        $this->assertNotNull($tournament->fresh()->handicaps_frozen_at);
        $this->actingAs($this->player)->patchJson($profileUrl, $this->profilePayload(7))->assertOk();
        $this->getJson('/api/me/registrations')->assertOk()
            ->assertJsonPath('data.0.handicapEvent', 9)->assertJsonPath('data.0.category', 'FIRST_SERIES');

        $this->actingAs($this->admin)->putJson('/api/tournaments', [
            'id' => $tournament->id, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
        ])->assertOk();
        $this->assertNull($tournament->fresh()->handicaps_frozen_at);
        $this->putJson('/api/tournaments', $closed)->assertOk();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'handicap_event' => 7, 'category' => 'FIRST_SERIES']);
    }

    public function test_profile_change_at_deadline_freezes_the_previous_value_before_the_scheduler_runs(): void
    {
        $tournament = $this->tournament(['registration_closes_at' => now()->addHour()]);
        $this->player->update(['current_handicap' => 9.1]);
        $id = $this->register($tournament);
        $this->patchJson('/api/users/updateMyData', $this->profilePayload(9))->assertOk();
        $this->travelTo($tournament->registration_closes_at);
        $this->patchJson('/api/users/updateMyData', $this->profilePayload(7))->assertOk();
        $frozenAt = $tournament->fresh()->handicaps_frozen_at;
        $this->assertNotNull($frozenAt);
        $this->assertDatabaseHas('registrations', ['id' => $id, 'handicap_event' => 9, 'category' => 'FIRST_SERIES']);
        $this->travel(1)->minute();
        app(\App\Services\TournamentHandicapFreeze::class)->closeDueTournaments();
        $this->assertTrue($tournament->fresh()->handicaps_frozen_at->equalTo($frozenAt));
        $this->assertDatabaseHas('registrations', ['id' => $id, 'handicap_event' => 9, 'category' => 'FIRST_SERIES']);
    }

    #[DataProvider('elapsedRegistrationDeadlines')]
    public function test_reopening_rejects_an_elapsed_deadline_even_with_a_replacement_date(int $seconds): void
    {
        $deadline = now()->addSeconds($seconds);
        $tournament = $this->tournament([
            'status' => Tournament::STATUS_INSCRIPTIONS_FERMEES,
            'registration_closes_at' => $deadline,
        ]);
        $reason = 'Impossible de rouvrir les inscriptions : la date de clôture est atteinte ou dépassée.';
        $detail = $this->actingAs($this->admin)->getJson("/api/tournaments/{$tournament->id}")
            ->assertOk()->assertJsonPath('data.registrationReopenBlockReason', $reason);
        $this->assertNotContains(Tournament::STATUS_INSCRIPTIONS_OUVERTES, $detail->json('data.nextStatuses'));

        $this->putJson('/api/tournaments', [
            'id' => $tournament->id,
            'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
            'registrationClosesAt' => now()->addDay()->toISOString(),
        ])->assertUnprocessable()->assertJsonPath('errors.status.0', $reason);
        $this->assertSame(Tournament::STATUS_INSCRIPTIONS_FERMEES, $tournament->fresh()->status);
        $this->assertTrue($tournament->fresh()->registration_closes_at->equalTo($deadline));
        $this->assertDatabaseCount('audit_events', 0);
    }

    public static function elapsedRegistrationDeadlines(): array
    {
        return ['at closing' => [0], 'after closing' => [-1]];
    }

    public function test_reopening_is_rolled_back_if_the_audit_cannot_be_written(): void
    {
        $tournament = $this->tournament(['status' => Tournament::STATUS_INSCRIPTIONS_FERMEES]);
        AuditEvent::creating(function (AuditEvent $event) {
            if ($event->action === 'tournament.reopen_registrations') {
                throw new \RuntimeException('Simulated audit failure');
            }
        });

        try {
            $this->actingAs($this->admin)->putJson('/api/tournaments', [
                'id' => $tournament->id, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
            ])->assertInternalServerError();
            $this->assertSame(Tournament::STATUS_INSCRIPTIONS_FERMEES, $tournament->fresh()->status);
            $this->assertDatabaseCount('audit_events', 0);
        } finally {
            AuditEvent::flushEventListeners();
        }
    }

    public function test_invalid_legacy_profile_precision_cannot_be_rounded_into_eligibility(): void
    {
        // SQLite preserves this raw malformed legacy value; validation must inspect it before a decimal cast.
        DB::table('users')->where('id', $this->player->id)->update(['current_handicap' => 9.09]);
        $t = $this->tournament();
        $this->actingAs($this->player->fresh())->postJson("/api/tournaments/{$t->id}/registrations")
            ->assertUnprocessable()->assertJsonValidationErrors('currentHandicap');
        $this->assertDatabaseCount('registrations', 0);
    }

    public function test_audit_failure_rolls_back_inline_guest_and_registration_together(): void
    {
        $t = $this->tournament();
        AuditEvent::creating(function (AuditEvent $event) {
            if ($event->action === 'registration.manual_add') {
                throw new \RuntimeException('Simulated audit failure');
            }
        });
        try {
            $this->actingAs($this->admin)->postJson("/api/admin/tournaments/{$t->id}/participants", ['guest' => $this->guestPayload()])
                ->assertStatus(500)->assertJsonPath('message', \App\Exceptions\SafeErrors::SERVER_MESSAGE);
            $this->assertDatabaseCount('guests', 0);
            $this->assertDatabaseCount('registrations', 0);
            $this->assertDatabaseCount('audit_events', 0);
        } finally {
            AuditEvent::flushEventListeners();
        }
    }

    public function test_guest_management_updates_archives_and_preserves_registration_history(): void
    {
        $guestId = $this->actingAs($this->admin)->postJson('/api/admin/guests', $this->guestPayload())
            ->assertCreated()->assertJsonPath('data.active', true)->json('data.id');
        $updated = array_merge($this->guestPayload(), ['firstName' => 'Invitée', 'currentHandicap' => 9.1]);
        $this->putJson("/api/admin/guests/{$guestId}", $updated)
            ->assertOk()->assertJsonPath('data.firstName', 'Invitée')->assertJsonPath('data.currentHandicap', 9.1);

        $tournament = $this->tournament();
        $registrationId = $this->postJson("/api/admin/tournaments/{$tournament->id}/participants", ['guestId' => $guestId])
            ->assertCreated()->json('data.id');
        $this->patchJson("/api/admin/guests/{$guestId}/archive", ['archived' => true])
            ->assertOk()->assertJsonPath('data.active', false);

        $this->assertDatabaseHas('registrations', ['id' => $registrationId, 'guest_id' => $guestId, 'status' => 'CONFIRMED']);
        $this->assertDatabaseHas('guests', ['id' => $guestId]);
        $this->assertDatabaseHas('audit_events', ['action' => 'guest.update', 'subject_id' => (string) $guestId]);
        $this->assertDatabaseHas('audit_events', ['action' => 'guest.archive', 'subject_id' => (string) $guestId]);

        $otherTournament = $this->tournament(['name' => 'Second tournament']);
        $this->postJson("/api/admin/tournaments/{$otherTournament->id}/participants", ['guestId' => $guestId])
            ->assertUnprocessable();
        $this->patchJson("/api/admin/guests/{$guestId}/archive", ['archived' => false])
            ->assertOk()->assertJsonPath('data.active', true);
        $this->postJson("/api/admin/tournaments/{$otherTournament->id}/participants", ['guestId' => $guestId])
            ->assertCreated();
    }

    public function test_only_apex_admin_can_manage_guests(): void
    {
        $guest = Guest::create([
            'first_name' => 'Guest', 'last_name' => 'APEX', 'gender' => 'FEMALE',
            'current_handicap' => 9.1, 'email' => 'private@example.test', 'phone_number' => '0611223344',
        ]);
        $payload = $this->guestPayload();
        $this->actingAs($this->player)->putJson("/api/admin/guests/{$guest->id}", $payload)->assertForbidden();
        $this->patchJson("/api/admin/guests/{$guest->id}/archive", ['archived' => true])->assertForbidden();
        $this->assertNull($guest->fresh()->archived_at);
    }

    public function test_casablanca_registration_window_and_saved_handicap_control_eligibility(): void
    {
        $tournament = $this->tournament([
            'date' => \Carbon\Carbon::parse('2027-01-17T09:00:00Z'),
        ]);
        $this->actingAs($this->admin)->putJson('/api/tournaments', [
            'id' => $tournament->id,
            'registrationOpensAt' => '2026-12-04T12:00:00+01:00',
            'registrationClosesAt' => '2027-01-15T18:00:00+01:00',
        ])->assertOk()
            ->assertJsonPath('data.registrationOpensAt', '2026-12-04T11:00:00.000000Z')
            ->assertJsonPath('data.registrationClosesAt', '2027-01-15T17:00:00.000000Z')
            ->assertJsonPath('data.localSchedule.registrationOpensAt', '2026-12-04T12:00:00+01:00')
            ->assertJsonPath('data.localSchedule.registrationClosesAt', '2027-01-15T18:00:00+01:00');
        $this->player->update(['current_handicap' => null]);
        $this->actingAs($this->player);
        $url = "/api/tournaments/{$tournament->id}";

        $this->travelTo(\Carbon\Carbon::parse('2026-12-04T11:59:59+01:00'));
        $this->getJson($url)->assertOk()->assertJsonPath('data.registrationOpen', false)
            ->assertJsonPath('data.canRegister', false)->assertJsonPath('data.catalogStatus', 'A_VENIR');
        $this->postJson($url.'/registrations')->assertUnprocessable();

        $this->travelTo(\Carbon\Carbon::parse('2026-12-04T12:00:00+01:00'));
        $this->getJson($url)->assertOk()->assertJsonPath('data.registrationOpen', true)
            ->assertJsonPath('data.canRegister', false);
        $this->patchJson('/api/users/updateMyData', $this->profilePayload('9.0'))->assertOk();
        $this->assertSame(9.0, (float) $this->player->fresh()->getRawOriginal('current_handicap'));
        $this->getJson($url)->assertOk()->assertJsonPath('data.canRegister', true)
            ->assertJsonPath('data.registrationBlockReason', null);
        $this->postJson($url.'/registrations')->assertCreated()->assertJsonPath('data.category', 'FIRST_SERIES');
        $this->getJson($url)->assertOk()->assertJsonPath('data.isRegistered', true)
            ->assertJsonPath('data.canRegister', false)->assertJsonPath('data.registeredCount', 1);
        $this->getJson('/api/tournaments/public-search?size=50')->assertOk()->assertJsonFragment([
            'id' => (string) $tournament->id, 'isRegistered' => true, 'registeredCount' => 1,
        ]);

        $this->travelTo(\Carbon\Carbon::parse('2027-01-15T18:00:00+01:00'));
        $this->actingAs($this->other)->getJson($url)->assertOk()
            ->assertJsonPath('data.registrationOpen', false)->assertJsonPath('data.canRegister', false);
        $this->postJson($url.'/registrations')->assertForbidden();
    }

    public function test_datetime_offsets_are_normalized_and_equal_closing_event_time_is_allowed(): void
    {
        $id = $this->actingAs($this->admin)->postJson('/api/tournaments', $this->payload([
            'date' => '2026-11-20T15:00:00+01:00',
            'registrationOpensAt' => '2026-11-17T13:00:00+01:00',
            'registrationClosesAt' => '2026-11-20T14:00:00Z',
        ]))->assertCreated()->assertJsonPath('data.date', '2026-11-20T14:00:00.000000Z')->json('data.id');
        $this->putJson('/api/tournaments', ['id' => $id, 'status' => 'INSCRIPTIONS_OUVERTES'])->assertOk();
        $this->actingAs($this->player)->postJson('/api/tournaments/'.$id.'/registrations')->assertCreated();
        $this->postJson('/api/login', ['email' => ['invalid'], 'password' => 'x'])->assertUnprocessable();
    }

    public function test_demo_seeder_is_additive_idempotent_and_does_not_reset_existing_records(): void
    {
        $legacy = $this->tournament(['name' => 'Existing tournament']);
        $before = $legacy->fresh()->getAttributes();
        $this->seed(ApexDemoSeeder::class);
        $counts = [User::count(), Tournament::count(), Guest::count(), TournamentRegistration::count(), AuditEvent::count()];
        $full = Tournament::where('name', 'APEX Demo — Full')->firstOrFail();
        $this->assertDatabaseHas('test_data_markers', ['type' => 'tournaments', 'record_id' => $full->id]);
        foreach ($full->registrations as $registration) {
            $this->assertDatabaseHas('test_data_markers', ['type' => 'registrations', 'record_id' => $registration->id]);
        }
        $this->assertDatabaseMissing('test_data_markers', ['type' => 'tournaments', 'record_id' => $legacy->id]);
        $this->assertSame($full->max_participants, $full->confirmedRegistrations()->count());
        $this->assertSame(2, Tournament::where('name', 'like', 'APEX Demo%')->where('status', 'INSCRIPTIONS_OUVERTES')->count());
        $demo = User::where('email', 'apex-demo-player-nine@example.test')->firstOrFail();
        $demo->update(['current_handicap' => 3.2]);
        $this->seed(ApexDemoSeeder::class);
        $this->assertSame($counts, [User::count(), Tournament::count(), Guest::count(), TournamentRegistration::count(), AuditEvent::count()]);
        $this->assertSame($before, $legacy->fresh()->getAttributes());
        $this->assertSame('3.2', $demo->fresh()->current_handicap);
        foreach (['reservations', 'time_slots', 'memberships', 'membership_requests', 'products', 'product_orders'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
    }

    public function test_new_registration_inherits_test_status_only_if_tournament_and_participant_are_marked(): void
    {
        $id = $this->actingAs($this->admin)->postJson('/api/tournaments', $this->payload(['testData' => true]))
            ->assertCreated()->json('data.id');
        $this->assertDatabaseHas('test_data_markers', ['type' => 'tournaments', 'record_id' => $id]);
        $this->putJson('/api/tournaments', ['id' => $id, 'status' => 'INSCRIPTIONS_OUVERTES'])->assertOk();
        $event = Tournament::findOrFail($id);
        $tests = app(\App\Services\TestDataService::class);
        $tests->mark($this->admin, 'users', $this->player->id, $tests->record('users', $this->player->id));

        $testRegistration = $this->register($event);
        $ordinaryRegistration = $this->register($event, $this->other);

        $this->assertDatabaseHas('test_data_markers', ['type' => 'registrations', 'record_id' => $testRegistration]);
        $this->assertDatabaseMissing('test_data_markers', ['type' => 'registrations', 'record_id' => $ordinaryRegistration]);
    }
}
