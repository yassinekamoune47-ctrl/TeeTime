<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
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
        $this->getJson('/api/admin/players')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/guests')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_registered_player_and_guest_are_removed_without_affecting_others_or_audit(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('avatars/player.jpg', 'fixture');
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player(['avatar_url' => '/storage/avatars/player.jpg', 'bio' => 'Fixture']);
        $other = $this->player();
        $guest = $this->guest();
        $first = $this->tournament();
        $second = $this->tournament();
        $owned = $this->registration($first, $player);
        $otherRegistration = $this->registration($first, $other);
        $guestRegistration = $this->registration($second, $guest);
        $this->registration($second, $player);
        $access = $player->createToken('fixture')->accessToken;
        AuditEvent::record($player, 'registration.create', $first);

        $this->actingAs($admin);
        foreach (["players/{$player->id}" => 2, "guests/{$guest->id}" => 1] as $path => $count) {
            $url = '/api/admin/'.$path;
            $token = $this->getJson($url.'/deletion-preview')->assertOk()
                ->assertJsonPath('data.registrationCount', $count)->assertJsonCount(0, 'data.blockers')->json('data.token');
            $this->deleteJson($url, ['token' => $token, 'confirmed' => true])->assertOk();
        }
        $this->assertDatabaseMissing('users', ['id' => $player->id]);
        $this->assertDatabaseMissing('guests', ['id' => $guest->id]);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $access->id]);
        $this->assertDatabaseMissing('registrations', ['id' => $owned]);
        $this->assertDatabaseMissing('registrations', ['id' => $guestRegistration]);
        $this->assertDatabaseHas('registrations', ['id' => $otherRegistration, 'user_id' => $other->id]);
        $this->assertDatabaseCount('tournaments', 2);
        $event = AuditEvent::where('action', 'registration.create')->firstOrFail();
        $this->assertNull($event->actor_id);
        $this->assertSame($player->id, $event->metadata['deletedActorId']);
        Storage::disk('public')->assertMissing('avatars/player.jpg');
    }

    public function test_permissions_financial_retention_and_rollback(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $player = $this->player();
        $event = $this->tournament();
        $registration = $this->registration($event, $player);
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
        $this->assertDatabaseHas('registrations', ['id' => $registration]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'participant.delete']);
        DB::unprepared('DROP TRIGGER reject_player_delete');
    }

    public function test_group_cleanup_preserves_other_entries_and_results_block_deletion(): void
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

        $event->update(['competition_results' => null]);
        $token = $this->getJson($url.'/deletion-preview')->assertOk()
            ->assertJsonPath('data.groupTournamentIds.0', $event->id)->json('data.token');
        $this->deleteJson($url, ['confirmed' => true, 'token' => $token])->assertOk();
        $this->assertDatabaseMissing('competition_entries', ['id' => $entry]);
        $this->assertDatabaseHas('competition_entries', ['id' => $otherEntry]);
        $this->assertSame([['entryIds' => [$otherEntry], 'size' => 1]], $event->fresh()->competition_groups);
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
