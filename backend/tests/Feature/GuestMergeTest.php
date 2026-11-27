<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class GuestMergeTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $player;

    private Guest $guest;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $this->player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $this->guest = Guest::create([
            'first_name' => 'Nadia', 'last_name' => 'Fixture', 'email' => 'guest@example.test',
            'gender' => 'FEMALE', 'current_handicap' => 8.5,
        ]);
        $this->url = "/api/admin/guests/{$this->guest->id}/merge";
    }

    public function test_preview_lists_registrations_without_transferring_them_and_confirmation_is_required(): void
    {
        $event = $this->tournament();
        $id = $this->registration($event);
        $this->actingAs($this->admin);
        $plan = $this->getJson($this->previewUrl())->assertOk()
            ->assertJsonPath('data.guest.id', (string) $this->guest->id)
            ->assertJsonPath('data.player.id', (string) $this->player->id)
            ->assertJsonPath('data.registrations.0.id', (string) $id)
            ->assertJsonPath('data.registrations.0.tournamentName', $event->name)
            ->assertJsonCount(0, 'data.conflicts')->json('data');
        $this->postJson($this->url, ['playerId' => $this->player->id, 'token' => $plan['token']])->assertUnprocessable();
        $this->postJson($this->url, ['playerId' => $this->player->id, 'confirmed' => true])->assertUnprocessable();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'guest_id' => $this->guest->id, 'user_id' => null]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'guest.merge']);
    }

    public function test_fusion_preserves_both_registration_types_and_the_guest_and_records_audit_once(): void
    {
        $legacy = $this->tournament();
        $competition = $this->tournament();
        $legacyId = $this->registration($legacy);
        $cancelledId = $this->registration($legacy, cancelled: true);
        $entryId = $this->competitionEntry($competition, $this->guest);
        $competition->update(['competition_groups' => [['entryIds' => [$entryId]]], 'competition_results' => [['entryIds' => [$entryId]]]]);
        $rows = [
            ['registrations', $legacyId, 'user:'.$this->player->id],
            ['registrations', $cancelledId, null],
            ['competition_entries', $entryId, null],
        ];
        $before = array_map(fn ($item) => (array) DB::table($item[0])->find($item[1]), $rows);

        $this->actingAs($this->admin);
        $plan = $this->getJson($this->previewUrl())->assertOk()->assertJsonCount(3, 'data.registrations')->json('data');
        $this->confirm($plan['token'])->assertOk()->assertJsonPath('data.registrationCount', 3)
            ->assertJsonPath('data.guest.mergedIntoPlayerId', (string) $this->player->id)
            ->assertJsonPath('data.guest.active', false);

        foreach ($rows as $index => [$table, $id, $activeKey]) {
            $expected = array_replace($before[$index], ['guest_id' => null, 'user_id' => $this->player->id]);
            if ($table === 'registrations') {
                $expected['active_key'] = $activeKey;
            } else {
                $expected['registration_user_id'] = $this->player->id;
                $expected['registration_guest_id'] = null;
            }
            $this->assertSame($expected, (array) DB::table($table)->find($id));
        }
        $this->assertDatabaseHas('guests', ['id' => $this->guest->id, 'email' => 'guest@example.test', 'merged_into_user_id' => $this->player->id]);
        $this->assertSame($competition->competition_groups, $competition->fresh()->competition_groups);
        $this->assertSame($competition->competition_results, $competition->fresh()->competition_results);
        $this->assertNotNull($this->guest->fresh()->archived_at);
        $this->patchJson("/api/admin/guests/{$this->guest->id}/archive", ['archived' => false])->assertConflict();
        $guestUrl = "/api/admin/guests/{$this->guest->id}";
        $this->putJson($guestUrl, [
            'firstName' => 'Edited', 'lastName' => 'Guest', 'gender' => 'FEMALE', 'currentHandicap' => 8.5,
        ])->assertConflict();
        $deletion = $this->getJson($guestUrl.'/deletion-preview')->assertOk()->json('data');
        $this->deleteJson($guestUrl, ['token' => $deletion['token'], 'confirmed' => true])->assertConflict();

        $this->confirm($plan['token'])->assertConflict();
        $this->getJson($this->previewUrl())->assertConflict();
        $audit = AuditEvent::where('action', 'guest.merge')->sole();
        $this->assertSame($this->admin->id, $audit->actor_id);
        $this->assertSame('guests', $audit->subject_type);
        $this->assertSame((string) $this->guest->id, $audit->subject_id);
        $this->assertSame((string) $this->player->id, $audit->metadata['playerId']);
        $this->assertSame($plan['registrations'], $audit->metadata['registrations']);
        $this->getJson('/api/admin/audit')->assertOk()
            ->assertJsonPath('data.0.guestMerge.playerId', (string) $this->player->id)
            ->assertJsonPath('data.0.guestMerge.registrationCount', 3);
    }

    public function test_duplicate_in_either_registration_table_blocks_the_entire_merge(): void
    {
        $legacy = $this->tournament();
        $competition = $this->tournament();
        $legacyId = $this->registration($legacy);
        $entryId = $this->competitionEntry($competition, $this->guest);
        $this->registration($legacy, $this->player, cancelled: true);
        $this->competitionEntry($competition, $this->player);

        $this->actingAs($this->admin);
        $plan = $this->getJson($this->previewUrl())->assertOk()->assertJsonCount(2, 'data.conflicts')
            ->assertJsonFragment(['tournamentId' => (string) $legacy->id, 'tournamentName' => $legacy->name])
            ->assertJsonFragment(['tournamentId' => (string) $competition->id, 'tournamentName' => $competition->name])->json('data');
        $this->confirm($plan['token'])->assertConflict();
        $this->assertDatabaseHas('registrations', ['id' => $legacyId, 'guest_id' => $this->guest->id, 'user_id' => null]);
        $this->assertDatabaseHas('competition_entries', ['id' => $entryId, 'guest_id' => $this->guest->id, 'user_id' => null]);
        $this->assertNull($this->guest->fresh()->merged_into_user_id);
        $this->assertDatabaseMissing('audit_events', ['action' => 'guest.merge']);
    }

    public function test_only_active_administrators_can_merge_and_stale_previews_are_rejected(): void
    {
        $this->getJson($this->previewUrl())->assertUnauthorized();
        $this->actingAs($this->player)->getJson($this->previewUrl())->assertForbidden();
        $this->confirm(str_repeat('a', 64))->assertForbidden();
        $this->actingAs($this->admin)->getJson($this->url.'-preview?playerId='.$this->admin->id)->assertUnprocessable();
        $id = $this->registration($this->tournament());
        $plan = $this->getJson($this->previewUrl())->assertOk()->json('data');
        DB::table('registrations')->where('id', $id)->update(['payment_amount' => '600.00']);
        $this->confirm($plan['token'])->assertConflict();
        $this->assertDatabaseHas('registrations', ['id' => $id, 'guest_id' => $this->guest->id, 'user_id' => null]);
    }

    public function test_audit_failure_rolls_back_the_guest_and_registration_updates(): void
    {
        $id = $this->registration($this->tournament());
        $this->actingAs($this->admin);
        $token = $this->getJson($this->previewUrl())->assertOk()->json('data.token');
        DB::unprepared("CREATE TRIGGER reject_guest_merge BEFORE INSERT ON audit_events WHEN NEW.action = 'guest.merge' BEGIN SELECT RAISE(ABORT, 'test rollback'); END");
        try {
            $this->confirm($token)->assertServerError();
            $this->assertDatabaseHas('registrations', ['id' => $id, 'guest_id' => $this->guest->id, 'user_id' => null]);
            $this->assertNull($this->guest->fresh()->merged_into_user_id);
            $this->assertNull($this->guest->fresh()->archived_at);
        } finally {
            DB::unprepared('DROP TRIGGER reject_guest_merge');
        }
    }

    private function previewUrl(): string
    {
        return $this->url.'-preview?playerId='.$this->player->id;
    }

    private function confirm(string $token): TestResponse
    {
        return $this->postJson($this->url, ['playerId' => $this->player->id, 'confirmed' => true, 'token' => $token]);
    }

    private function tournament(): Tournament
    {
        return Tournament::create(['name' => 'Tournoi '.Str::random(5), 'location' => 'Rabat', 'date' => now()->addDay(), 'status' => 'BROUILLON']);
    }

    private function registration(Tournament $event, ?User $player = null, bool $cancelled = false): int
    {
        return DB::table('registrations')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $player?->id, 'guest_id' => $player ? null : $this->guest->id,
            'handicap_event' => 8.5, 'category' => 'FIRST_SERIES', 'status' => $cancelled ? 'CANCELLED' : 'CONFIRMED',
            'origin' => $player ? 'PLAYER' : 'GUEST',
            'active_key' => $cancelled ? null : ($player ? 'user:'.$player->id : 'guest:'.$this->guest->id),
            'cancelled_at' => $cancelled ? now() : null, 'cancelled_by' => $cancelled ? $this->admin->id : null,
            'payment_status' => 'PAID', 'payment_amount' => 500, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function competitionEntry(Tournament $event, User|Guest $participant): int
    {
        return DB::table('competition_entries')->insertGetId([
            'tournament_id' => $event->id, 'user_id' => $participant instanceof User ? $participant->id : null,
            'guest_id' => $participant instanceof Guest ? $participant->id : null,
            'reference' => (string) Str::ulid(), 'status' => 'WAITLISTED', 'handicap' => 8.5, 'category' => 'Test',
            'payment_amount' => 500, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
