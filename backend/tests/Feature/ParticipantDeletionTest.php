<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\User;
use App\Services\ParticipantDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ParticipantDeletionTest extends TestCase
{
    use RefreshDatabase;

    public function test_empty_suspended_player_and_archived_guest_can_be_deleted(): void
    {
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player(['status' => 'SUSPENDED']);
        $guest = $this->guest();
        $guest->update(['archived_at' => now()]);
        $this->actingAs($admin);
        foreach (["players/{$player->id}", "guests/{$guest->id}"] as $path) {
            $url = '/api/admin/'.$path;
            $token = $this->getJson($url.'/deletion-preview')->assertOk()
                ->assertJsonPath('data.registrationCount', 0)->json('data.token');
            $this->deleteJson($url, ['token' => $token])->assertUnprocessable();
            $this->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertOk();
        }
        $this->assertDatabaseHas('audit_events', ['actor_id' => $admin->id, 'action' => 'participant.delete', 'subject_type' => 'users', 'subject_id' => $player->id]);
        $this->assertDatabaseHas('audit_events', ['actor_id' => $admin->id, 'action' => 'participant.delete', 'subject_type' => 'guests', 'subject_id' => $guest->id]);
        $this->getJson('/api/admin/players')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/guests')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_registered_player_and_guest_cannot_be_deleted_and_can_be_suspended(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player();
        $guest = $this->guest();
        $event = $this->tournament();
        $this->actingAs($admin);

        // A previously valid empty-profile token must not defeat the transactional history check.
        $playerUrl = "/api/admin/players/{$player->id}";
        $emptyToken = $this->getJson($playerUrl.'/deletion-preview')->assertOk()->json('data.token');
        $playerRegistration = $this->registration($event, $player);
        $guestRegistration = $this->registration($event, $guest);
        DB::table('registrations')->where('id', $guestRegistration)->update([
            'status' => 'CANCELLED', 'active_key' => null,
            'cancelled_at' => now(), 'cancelled_by' => $admin->id,
        ]);

        foreach ([$playerUrl, "/api/admin/guests/{$guest->id}"] as $url) {
            $token = $this->getJson($url.'/deletion-preview')->assertOk()
                ->assertJsonPath('data.registrationCount', 1)
                ->assertJsonPath('data.blockers.0', ParticipantDeletionService::HISTORY_BLOCKER)->json('data.token');
            $this->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertConflict()
                ->assertJsonPath('message', ParticipantDeletionService::HISTORY_BLOCKER);
        }
        $this->deleteJson($playerUrl, ['token' => $emptyToken, 'confirmed' => true])->assertConflict()
            ->assertJsonPath('message', ParticipantDeletionService::HISTORY_BLOCKER);

        $this->patchJson('/api/users/change-status', ['userId' => $player->id, 'status' => 'SUSPENDED'])->assertOk();
        $this->patchJson("/api/admin/guests/{$guest->id}/archive", ['archived' => true])->assertOk();
        $this->assertDatabaseHas('users', ['id' => $player->id, 'status' => 'SUSPENDED']);
        $this->assertNotNull($guest->fresh()->archived_at);
        $this->assertDatabaseHas('registrations', ['id' => $playerRegistration, 'user_id' => $player->id, 'status' => 'CONFIRMED']);
        $this->assertDatabaseHas('registrations', ['id' => $guestRegistration, 'guest_id' => $guest->id, 'status' => 'CANCELLED']);
        $this->assertDatabaseHas('audit_events', ['action' => 'participant.delete_blocked', 'subject_type' => 'guests', 'subject_id' => $guest->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'user.suspend', 'subject_id' => $player->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'guest.archive', 'subject_id' => $guest->id]);
    }

    public function test_permissions_financial_retention_and_rollback(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player();
        $url = "/api/admin/players/{$player->id}";
        $this->getJson($url.'/deletion-preview')->assertUnauthorized();
        $this->actingAs($player)->deleteJson($url, ['confirmed' => true, 'token' => str_repeat('a', 64)])->assertForbidden();
        $this->actingAs($admin);
        $product = \App\Models\Product::create(['name' => 'Payment fixture', 'price' => 10]);
        $order = DB::table('product_orders')->insertGetId(['user_id' => $player->id, 'product_id' => $product->id, 'payment_status' => 'PAID']);
        $plan = $this->getJson($url.'/deletion-preview')->assertOk()->json('data');
        $this->assertStringContainsString('product_orders', implode(' ', $plan['blockers']));
        $this->deleteJson($url, ['confirmed' => true, 'token' => $plan['token']])->assertConflict();
        $this->assertDatabaseHas('product_orders', ['id' => $order, 'payment_status' => 'PAID']);
        DB::table('product_orders')->where('id', $order)->delete();

        DB::unprepared('CREATE TRIGGER reject_player_delete BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT, "test rollback"); END');
        $token = $this->getJson($url.'/deletion-preview')->assertOk()->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertServerError();
        $this->assertDatabaseHas('users', ['id' => $player->id]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'participant.delete']);
        DB::unprepared('DROP TRIGGER reject_player_delete');
    }

    public function test_competition_entry_blocks_deletion_and_preserves_groups_and_results(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player();
        $other = $this->player();
        $event = $this->tournament();
        $entry = $this->competitionEntry($event, $player);
        $otherEntry = $this->competitionEntry($event, $other);
        $event->update([
            'competition_groups' => [['entryIds' => [$entry, $otherEntry], 'size' => 2]],
            'competition_results' => [['entryIds' => [$entry]]],
        ]);
        $url = "/api/admin/players/{$player->id}";
        $plan = $this->actingAs($admin)->getJson($url.'/deletion-preview')->assertOk()->json('data');
        $this->assertNotEmpty($plan['blockers']);
        $this->deleteJson($url, ['confirmed' => true, 'token' => $plan['token']])->assertConflict();
        $this->assertDatabaseHas('competition_entries', ['id' => $entry]);

        $this->assertDatabaseHas('competition_entries', ['id' => $otherEntry]);
        $this->assertSame([['entryIds' => [$entry, $otherEntry], 'size' => 2]], $event->fresh()->competition_groups);
        $this->assertSame([['entryIds' => [$entry]]], $event->fresh()->competition_results);

        $event->update(['competition_groups' => null, 'competition_results' => null]);
        $token = $this->getJson($url.'/deletion-preview')->assertOk()->assertJsonPath('data.registrationCount', 1)->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertConflict();
        $this->assertDatabaseHas('competition_entries', ['id' => $entry]);
    }

    private function competitionEntry(Tournament $event, User $player): int
    {
        return DB::table('competition_entries')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player->id,
            'reference' => (string) \Illuminate\Support\Str::ulid(), 'status' => 'CONFIRMED', 'handicap' => 9, 'category' => 'Test',
        ]);
    }

    private function player(array $attributes = []): User
    {
        return User::factory()->create($attributes + ['role' => 'PLAYER', 'status' => 'ACTIVE']);
    }

    private function guest(): Guest
    {
        return Guest::create(['first_name' => 'Guest', 'last_name' => 'Fixture', 'gender' => 'FEMALE', 'current_handicap' => 9]);
    }

    private function tournament(): Tournament
    {
        return Tournament::create(['name' => 'Fixture', 'location' => 'Rabat', 'date' => now()->addDay(), 'status' => 'BROUILLON']);
    }

    private function registration(Tournament $event, User|Guest $person): int
    {
        $guest = $person instanceof Guest;
        return DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $guest ? null : $person->id, 'guest_id' => $guest ? $person->id : null,
            'handicap_event' => 9, 'category' => 'FIRST_SERIES', 'status' => 'CONFIRMED',
            'origin' => $guest ? 'GUEST' : 'PLAYER', 'active_key' => ($guest ? 'guest:' : 'user:').$person->id,
        ]);
    }
}
