<?php

namespace Tests\Feature;

use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class TestDataManagementTest extends TestCase
{
    use RefreshDatabase;

    private const API = '/api/admin/test-data';

    public function test_requires_explicit_mark_preview_and_confirmation_and_protects_main_admin(): void
    {
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        User::factory()->create(['id' => 37, 'role' => 'PLAYER']);
        $test = $this->tournament('Test explicitly selected');
        $real = $this->tournament('Test is only a name');

        $this->getJson(self::API)->assertUnauthorized();
        $this->actingAs($player)->getJson(self::API)->assertForbidden();
        $this->postJson(self::API.'/markers', ['type' => 'tournaments', 'id' => $test->id, 'confirmedTest' => true])->assertForbidden();
        $this->actingAs($admin)->getJson(self::API)->assertOk()->assertJsonCount(0, 'data.data');
        $this->postJson(self::API.'/markers', ['type' => 'users', 'id' => 37, 'confirmedTest' => true])->assertConflict();
        $this->postJson(self::API.'/markers', ['type' => 'tournaments', 'id' => $test->id])->assertUnprocessable();

        $marker = $this->mark('tournaments', $test->id);
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$marker]])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => [$marker], 'token' => $plan['token']])->assertUnprocessable();
        $test->update(['name' => 'Changed after preview']);
        $this->deleteJson(self::API, ['markers' => [$marker], 'token' => $plan['token'], 'confirmed' => true])->assertConflict();
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$marker]])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => [$marker], 'token' => $plan['token'], 'confirmed' => true])->assertOk();
        $this->assertDatabaseMissing('tournaments', ['id' => $test->id]);
        $this->assertDatabaseHas('tournaments', ['id' => $real->id]);
        $this->assertDatabaseHas('audit_events', ['subject_id' => $test->id, 'action' => 'test_data.deleted']);
    }

    public function test_bulk_cleanup_preserves_tournaments_with_current_or_historical_registrations(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $this->actingAs($admin);
        $event = $this->tournament('Event');
        $user = User::factory()->create();
        $registration = DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $user->id, 'handicap_event' => 7,
            'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'PLAYER', 'active_key' => 'user:'.$user->id,
        ]);
        $eventMarker = $this->mark('tournaments', $event->id);
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$eventMarker]])->assertOk()->json('data');
        $this->assertNotEmpty($plan['blockers']);
        $this->deleteJson(self::API, ['markers' => [$eventMarker], 'token' => $plan['token'], 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $registrationMarker = $this->mark('registrations', $registration);
        $userMarker = $this->mark('users', $user->id);
        $participantMarkers = [$userMarker, $registrationMarker];
        $plan = $this->postJson(self::API.'/preview', ['markers' => $participantMarkers])->assertOk()->json('data');
        $this->assertContains(\App\Services\ParticipantDeletionService::HISTORY_BLOCKER, $plan['blockers']);
        $this->deleteJson(self::API, ['markers' => $participantMarkers, 'token' => $plan['token'], 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('registrations', ['id' => $registration, 'user_id' => $user->id]);
        $markers = [$eventMarker, $registrationMarker];
        $plan = $this->postJson(self::API.'/preview', ['markers' => $markers])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => $markers, 'token' => $plan['token'], 'confirmed' => true])
            ->assertConflict();
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$registrationMarker]])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => [$registrationMarker], 'token' => $plan['token'], 'confirmed' => true])->assertOk();
        $this->assertDatabaseMissing('registrations', ['id' => $registration]);
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$eventMarker]])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => [$eventMarker], 'token' => $plan['token'], 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('tournaments', ['id' => $event->id, 'has_registration_history' => true]);
        $this->assertDatabaseHas('users', ['id' => $user->id]);

        $token = $user->createToken('test-session')->accessToken;
        DB::table('sessions')->insert([
            'id' => 'synthetic-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => 1,
        ]);
        $plan = $this->postJson(self::API.'/preview', ['markers' => [$userMarker]])->assertOk()
            ->assertJsonPath('data.items.0.credentials.sessions', 1)
            ->assertJsonPath('data.items.0.credentials.personal_access_tokens', 1)->json('data');
        $this->deleteJson(self::API, ['markers' => [$userMarker], 'token' => $plan['token'], 'confirmed' => true])->assertOk();
        $this->assertDatabaseMissing('sessions', ['id' => 'synthetic-session']);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $token->id]);
        $this->assertDatabaseHas('users', ['id' => $admin->id]);
    }

    private function mark(string $type, int $id): int
    {
        $this->postJson(self::API.'/markers', ['type' => $type, 'id' => $id, 'confirmedTest' => true])->assertCreated();

        return DB::table('test_data_markers')->where(['type' => $type, 'record_id' => $id])->value('id');
    }

    public function test_apex_delete_requires_confirmation_and_scopes_real_registrations(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = User::factory()->create();
        $event = $this->tournament('Tournament targeted through the dashboard');
        $other = $this->tournament('Unrelated test tournament');
        $this->actingAs($admin);
        $otherMarker = $this->mark('tournaments', $other->id);
        $unrelatedRegistration = DB::table('registrations')->insertGetId([
            'tournament_id' => $other->id, 'user_id' => $player->id, 'handicap_event' => 7,
            'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'PLAYER', 'active_key' => 'user:'.$player->id,
        ]);
        $registration = DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player->id, 'handicap_event' => 7,
            'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'PLAYER', 'active_key' => 'user:'.$player->id,
        ]);
        $url = '/api/tournaments/'.$event->id;
        $this->actingAs($apex)->deleteJson($url)->assertUnprocessable();
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $token = $this->actingAs($apex)->getJson($url.'/deletion-preview')->assertOk()
            ->assertJsonCount(2, 'data.items')->assertJsonPath('data.registrationCount', 1)->assertJsonCount(1, 'data.blockers')->json('data.token');
        $this->deleteJson($url, ['token' => $token])->assertUnprocessable();
        $this->actingAs($player)->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertForbidden();
        $this->actingAs($apex)->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('tournaments', ['id' => $event->id]);
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $this->assertDatabaseHas('users', ['id' => $player->id]);
        $this->assertDatabaseHas('tournaments', ['id' => $other->id]);
        $this->assertDatabaseHas('registrations', ['id' => $unrelatedRegistration, 'tournament_id' => $other->id]);
        $this->assertDatabaseHas('test_data_markers', ['id' => $otherMarker]);
    }

    public function test_managed_tournament_rechecks_inline_results_after_preview(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $this->actingAs($admin);
        $event = $this->tournament('Managed competition');
        $event->update(['competition_format' => 'STROKE_PLAY']);
        $this->mark('tournaments', $event->id);
        $url = '/api/admin/competitions/'.$event->id;
        $token = $this->getJson($url.'/deletion-preview')->assertOk()->assertJsonCount(1, 'data.items')->json('data.token');
        $player = User::factory()->create();
        $entry = DB::table('competition_entries')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player->id,
            'reference' => (string) \Illuminate\Support\Str::ulid(), 'status' => 'CONFIRMED', 'handicap' => 9, 'category' => 'Test',
        ]);
        $pending = DB::table('competition_entries')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => User::factory()->create()->id,
            'reference' => (string) \Illuminate\Support\Str::ulid(), 'status' => 'PENDING', 'handicap' => 9, 'category' => 'Test',
        ]);
        $event->update(['competition_results' => [['rank' => 1, 'entryIds' => [$entry]]]]);
        $this->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertConflict();
        $this->assertNotEmpty($event->fresh()->competition_results);
        $token = $this->getJson($url.'/deletion-preview')->assertOk()->assertJsonCount(3, 'data.items')->json('data.token');
        $this->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('tournaments', ['id' => $event->id]);
        $this->assertDatabaseHas('competition_entries', ['id' => $entry]);
        $this->assertDatabaseHas('competition_entries', ['id' => $pending]);
        $this->assertDatabaseHas('users', ['id' => $player->id]);
    }

    public function test_apex_admin_can_review_and_explicitly_mark_only_a_registration_of_the_selected_tournament(): void
    {
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $event = $this->tournament('Review tournament');
        $other = $this->tournament('Other tournament');
        $registration = DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player->id, 'handicap_event' => 9,
            'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'ADMIN', 'active_key' => 'user:'.$player->id,
        ]);
        $base = '/api/tournaments/'.$event->id;
        $url = $base.'/deletion-registrations/'.$registration;
        $this->actingAs($player)->getJson($url)->assertForbidden();
        $token = $this->actingAs($apex)->getJson($url)->assertOk()
            ->assertJsonPath('data.userId', $player->id)->assertJsonPath('data.origin', 'ADMIN')->json('data.reviewToken');
        $this->postJson($url.'/confirm-test', ['reviewToken' => $token])->assertUnprocessable();
        $this->postJson('/api/tournaments/'.$other->id.'/deletion-registrations/'.$registration.'/confirm-test',
            ['reviewToken' => $token, 'confirmedTest' => true])->assertNotFound();
        $this->assertDatabaseCount('test_data_markers', 0);

        DB::table('registrations')->where('id', $registration)->update(['handicap_event' => 8]);
        $this->postJson($url.'/confirm-test', ['reviewToken' => $token, 'confirmedTest' => true])->assertConflict();
        $token = $this->getJson($url)->assertOk()->json('data.reviewToken');
        $this->postJson($url.'/confirm-test', ['reviewToken' => $token, 'confirmedTest' => true])->assertOk();
        $this->getJson($base.'/deletion-preview')->assertOk()
            ->assertJsonCount(2, 'data.items')->assertJsonCount(1, 'data.blockers');
        $this->assertDatabaseHas('registrations', ['id' => $registration, 'handicap_event' => 8]);
        $this->assertDatabaseHas('test_data_markers', ['type' => 'registrations', 'record_id' => $registration, 'marked_by' => $apex->id]);
        $this->assertDatabaseHas('users', ['id' => $player->id]);
    }

    public function test_batch_review_rolls_back_on_stale_input_and_never_marks_unselected_registrations(): void
    {
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $event = $this->tournament('Tournament with mixed registrations');
        $this->actingAs($apex);
        $base = '/api/tournaments/'.$event->id;
        $reviewPath = $base.'/deletion-registrations';
        $registrations = [];
        foreach (User::factory()->count(3)->create() as $player) {
            $registrations[] = DB::table('registrations')->insertGetId([
                'tournament_id' => $event->id, 'user_id' => $player->id, 'handicap_event' => 9,
                'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'ADMIN', 'active_key' => 'user:'.$player->id,
            ]);
        }
        [$first, $second, $unselected] = $registrations;
        $reviewed = fn (int $id) => ['id' => $id, 'reviewToken' => $this->getJson($reviewPath.'/'.$id)->assertOk()->json('data.reviewToken')];
        $selected = [$reviewed($first), $reviewed($second)];
        $this->postJson($reviewPath.'/confirm-test', ['registrations' => $selected])->assertUnprocessable();

        DB::table('registrations')->where('id', $second)->update(['handicap_event' => 8]);
        $this->postJson($reviewPath.'/confirm-test', ['confirmedTest' => true, 'registrations' => $selected])->assertConflict();
        $this->assertDatabaseCount('test_data_markers', 0);
        $this->assertDatabaseMissing('audit_events', ['action' => 'test_data.marked']);

        $selected[1] = $reviewed($second);
        $this->postJson($reviewPath.'/confirm-test', ['confirmedTest' => true, 'registrations' => $selected])
            ->assertOk()->assertJsonPath('data.marked', 2);
        $this->assertDatabaseCount('registrations', 3);
        $this->assertDatabaseMissing('test_data_markers', ['type' => 'registrations', 'record_id' => $unselected]);
        $this->getJson($base.'/deletion-preview')->assertOk()->assertJsonCount(4, 'data.items')->assertJsonCount(1, 'data.blockers');
        $this->assertDatabaseHas('tournaments', ['id' => $event->id]);
        $this->assertDatabaseCount('registrations', 3);
    }

    public function test_result_sets_have_independent_markers_and_audit_authors_are_preserved(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $player = User::factory()->create(['role' => 'PLAYER']);
        $this->actingAs($admin);
        $event = $this->tournament('Competition');
        $event->update([
            'status' => 'RESULTATS_PUBLIES',
            'competition_results' => [['rank' => 1, 'score' => '72', 'entryIds' => []]],
            'competition_groups' => [['entryIds' => []]],
        ]);
        $result = $this->mark('results', $event->id);
        $event->update(['competition_results' => [['rank' => 1, 'score' => '73', 'entryIds' => []]]]);
        $preview = $this->postJson(self::API.'/preview', ['markers' => [$result]])->assertOk()->json('data');
        $this->assertNotEmpty($preview['blockers']);

        $this->mark('results', $event->id);
        $preview = $this->postJson(self::API.'/preview', ['markers' => [$result]])->assertOk()->json('data');
        $this->deleteJson(self::API, ['markers' => [$result], 'token' => $preview['token'], 'confirmed' => true])->assertOk();
        $this->assertNull($event->fresh()->competition_results);
        $this->assertSame('TERMINE', $event->fresh()->status);
        $this->assertNotEmpty($event->fresh()->competition_groups);

        DB::table('audit_events')->insert(['actor_id' => $player->id, 'action' => 'test.history', 'subject_type' => 'tournaments', 'subject_id' => $event->id]);
        $user = $this->mark('users', $player->id);
        $preview = $this->postJson(self::API.'/preview', ['markers' => [$user]])->assertOk()->json('data');
        $this->assertNotEmpty($preview['blockers']);
        $this->deleteJson(self::API, ['markers' => [$user], 'token' => $preview['token'], 'confirmed' => true])->assertConflict();
        $this->assertDatabaseHas('audit_events', ['actor_id' => $player->id, 'action' => 'test.history']);
    }

    public function test_tournament_12_preserves_both_unmarked_demo_registrations(): void
    {
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $this->actingAs($apex);
        $event = new Tournament(['name' => 'APEX Demo — Full', 'location' => 'Rabat', 'date' => now()->addDay(), 'status' => 'BROUILLON']);
        $event->id = 12;
        $event->save();
        foreach ([8, 9] as $id) {
            $player = User::factory()->create();
            DB::table('registrations')->insert([
                'id' => $id, 'tournament_id' => 12, 'user_id' => $player->id, 'handicap_event' => 9,
                'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'ADMIN',
                'active_key' => 'user:'.$player->id, 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        $tests = app(\App\Services\TestDataService::class);
        $tests->mark($apex, 'tournaments', 12, (object) $event->getAttributes());
        $base = '/api/tournaments/12';
        \App\Models\AuditEvent::record($apex, 'tournament.create', $event, ['demo' => true]);
        foreach ([8, 9] as $id) {
            \App\Models\AuditEvent::record($apex, 'registration.manual_add', \App\Models\TournamentRegistration::findOrFail($id), ['demo' => true]);
        }
        $preview = $this->getJson($base.'/deletion-preview')->assertOk()->assertJsonCount(3, 'data.items')
            ->assertJsonCount(1, 'data.blockers')->json('data');
        $this->assertDatabaseCount('test_data_markers', 1);
        $this->deleteJson($base, ['confirmed' => true, 'token' => $preview['token']])->assertConflict();
        $this->assertDatabaseHas('tournaments', ['id' => 12]);
        $this->assertDatabaseCount('registrations', 2);
        $this->assertDatabaseCount('users', 3);
        $this->assertDatabaseHas('audit_events', ['subject_type' => 'registrations', 'subject_id' => '8', 'action' => 'registration.manual_add']);
    }

    public function test_financial_dependency_blocks_deletion_and_failed_delete_preserves_markers(): void
    {
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $this->actingAs($apex);
        $event = $this->tournament('Protected payment');
        $player = User::factory()->create();
        $registration = DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player->id, 'handicap_event' => 9,
            'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED', 'origin' => 'ADMIN', 'active_key' => 'user:'.$player->id,
        ]);
        $tests = app(\App\Services\TestDataService::class);
        $tests->mark($apex, 'registrations', $registration, $tests->record('registrations', $registration));
        $base = '/api/tournaments/'.$event->id;
        \Illuminate\Support\Facades\Schema::create('synthetic_payments', function ($table) {
            $table->id();
            $table->foreignId('registration_id')->constrained('registrations')->cascadeOnDelete();
            $table->string('status');
        });
        DB::table('synthetic_payments')->insert(['registration_id' => $registration, 'status' => 'CONFIRMED']);
        $preview = $this->getJson($base.'/deletion-preview')->assertOk()->json('data');
        $this->assertStringContainsString('synthetic_payments', implode(' ', $preview['blockers']));
        $this->deleteJson($base, ['confirmed' => true, 'token' => $preview['token']])->assertConflict();
        $this->assertDatabaseHas('synthetic_payments', ['registration_id' => $registration]);
        \Illuminate\Support\Facades\Schema::drop('synthetic_payments');

        DB::unprepared('CREATE TRIGGER reject_test_tournament_delete BEFORE DELETE ON tournaments BEGIN SELECT RAISE(ABORT, "test rollback"); END');
        $empty = $this->tournament('Empty tournament subject to a database failure');
        $tests->mark($apex, 'tournaments', $empty->id, $tests->record('tournaments', $empty->id));
        $emptyUrl = '/api/tournaments/'.$empty->id;
        $preview = $this->getJson($emptyUrl.'/deletion-preview')->assertOk()->assertJsonCount(0, 'data.blockers')->json('data');
        $this->deleteJson($emptyUrl, ['confirmed' => true, 'token' => $preview['token']])->assertServerError();
        $this->assertDatabaseHas('test_data_markers', ['type' => 'tournaments', 'record_id' => $empty->id]);
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $this->assertDatabaseHas('tournaments', ['id' => $event->id]);
        $this->assertDatabaseHas('test_data_markers', ['type' => 'registrations', 'record_id' => $registration]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'test_data.deleted']);
        DB::unprepared('DROP TRIGGER reject_test_tournament_delete');
    }

    public function test_tournament_14_preserves_cancelled_and_confirmed_registrations(): void
    {
        $apex = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = User::factory()->create();
        $guest = \App\Models\Guest::create(['first_name' => 'Test', 'last_name' => 'Guest', 'gender' => 'FEMALE', 'current_handicap' => 9]);
        $event = new Tournament(['name' => 'APEX Recette', 'location' => 'Rabat', 'date' => now()->addDay(), 'status' => 'ARCHIVE']);
        $event->id = 14;
        $event->save();
        foreach ([12 => 'PLAYER', 13 => 'GUEST', 14 => 'ADMIN'] as $id => $origin) {
            $cancelled = $id !== 14;
            DB::table('registrations')->insert([
                'id' => $id, 'tournament_id' => $event->id,
                'user_id' => $origin === 'GUEST' ? null : $player->id, 'guest_id' => $origin === 'GUEST' ? $guest->id : null,
                'origin' => $origin, 'handicap_event' => 9, 'category' => 'FIRST_SERIES',
                'status' => $cancelled ? 'CANCELLED' : 'CONFIRMED',
                'cancelled_at' => $cancelled ? now() : null, 'cancelled_by' => $cancelled ? $apex->id : null,
                'active_key' => $cancelled ? null : 'user:'.$player->id,
            ]);
        }
        $service = app(\App\Services\TestDataService::class);
        $service->mark($apex, 'tournaments', 14, $service->record('tournaments', 14));
        $url = '/api/tournaments/14';
        $token = $this->actingAs($apex)->getJson($url.'/deletion-preview')->assertJsonCount(4, 'data.items')
            ->assertJsonCount(1, 'data.blockers')->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertConflict();
        $this->assertDatabaseCount('registrations', 3);
        $this->assertDatabaseHas('users', ['id' => $player->id]);
        $this->assertDatabaseHas('guests', ['id' => $guest->id]);
    }

    private function tournament(string $name): Tournament
    {
        return Tournament::create(['name' => $name, 'location' => 'Rabat', 'date' => now()->addDay(), 'status' => 'BROUILLON']);
    }
}
