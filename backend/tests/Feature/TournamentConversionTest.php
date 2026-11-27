<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Guest;
use App\Models\TournamentScoringConfig;
use App\Models\Tournament;
use App\Models\User;
use App\Services\TournamentTimeZone;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class TournamentConversionTest extends TestCase
{
    private Tournament $event;
    private string $base;
    private array $payload;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $this->artisan('migrate')->assertSuccessful();
        $this->admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        Sanctum::actingAs($this->admin);
        $club = Club::create(['name' => 'Club test', 'city' => 'Rabat', 'address' => 'Adresse']);
        $course = GolfCourse::create(['club_id' => $club->id, 'name' => 'Parcours', 'location' => 'Rabat',
            'number_of_holes' => 18, 'price_per_player' => 0, 'is_active' => true]);
        $start = now(TournamentTimeZone::NAME)->addDays(7)->setTime(9, 0);
        $this->event = Tournament::create([
            'club_id' => $club->id, 'golf_course_id' => $course->id, 'course_name' => $course->name,
            'name' => 'Coupe', 'description' => 'Coupe annuelle', 'location' => 'Rabat',
            'date' => $start->copy()->utc(), 'registration_opens_at' => now()->subDay(),
            'registration_closes_at' => now()->addDay(), 'max_participants' => 20,
            'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES, 'entry_fee' => 150,
        ]);
        $this->base = '/api/admin/tournaments/'.$this->event->id;
        $this->payload = ['confirmed' => true, 'conditions' => 'Ouvert aux membres',
            'endsAt' => $start->copy()->addHours(8)->format('Y-m-d\TH:i')];
    }

    public function test_conversion_preserves_identity_and_history_and_enables_group_scoring(): void
    {
        $player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $event = $this->event->refresh();
        $before = $event->only(['id', 'name', 'description', 'date', 'location', 'club_id', 'golf_course_id',
            'registration_opens_at', 'registration_closes_at', 'entry_fee', 'max_participants', 'status']);
        $row = $event->registrations()->create(['user_id' => $player->id, 'origin' => 'PLAYER',
            'active_key' => 'u:'.$player->id, 'status' => 'CONFIRMED', 'handicap_event' => 8,
            'category' => 'FIRST_SERIES', 'payment_status' => 'PAID', 'payment_amount' => 150])->refresh();
        $original = $row->getRawOriginal();
        $this->getJson($this->base.'/conversion-preview')->assertOk()->assertJsonPath('data.issues', []);
        $this->postJson($this->base.'/convert-to-competition', $this->payload)->assertOk()->assertJsonPath('data.id', (string) $event->id);
        $this->assertEquals($before, $event->refresh()->only(array_keys($before)));
        $this->assertSame($original, $row->refresh()->getRawOriginal());
        $this->assertFalse(Tournament::legacy()->whereKey($event->id)->exists());
        $this->assertDatabaseCount('tournaments', 1);
        $this->getJson('/api/dashboard/apex')->assertOk()->assertJsonPath('data.confirmedRegistrations', 0)
            ->assertJsonCount(0, 'data.recentRegistrations');
        $this->postJson("/api/registrations/{$row->id}/cancel")->assertNotFound();
        $this->assertSame($original, $row->refresh()->getRawOriginal());
        $this->assertDatabaseCount('scorecards', 0);
        $this->assertDatabaseHas('audit_events', ['action' => 'competition.converted', 'actor_id' => $this->admin->id]);
        $this->postJson($this->base.'/convert-to-competition', $this->payload)->assertConflict();
        $entry = $event->competitionEntries()->sole();
        $this->assertSame($player->id, (int) $entry->user_id);
        $this->assertSame('PAID', $entry->payment_status);
        $this->assertSame('150.00', $entry->payment_amount);
        $adminPath = '/api/admin/competitions/'.$event->id;
        $this->getJson($adminPath)->assertOk()->assertJsonPath('data.format', 'STROKE_PLAY');
        $scoring = $this->base.'/scoring';
        $hole = $this->putJson($scoring.'/configuration', [
            'golfCourseId' => $event->golf_course_id,
            'holes' => array_map(fn ($n) => ['holeNumber' => $n, 'par' => 4], range(1, 18)),
        ])->assertOk()->json('data.holes.0.id');
        $this->assertDatabaseCount('scorecards', 0);
        $group = $this->putJson($adminPath.'/groups', ['groups' => [[
            'round' => 1, 'time' => $event->date->copy()->timezone(TournamentTimeZone::NAME)->format('Y-m-d\TH:i'),
            'hole' => 1, 'entryIds' => [$entry->id],
        ]]])->assertOk()->json('data.adminGroups.0.groupId');
        $keeper = User::factory()->create(['role' => 'SCOREKEEPER', 'status' => 'ACTIVE']);
        $this->putJson($scoring.'/groups/'.$group, ['scorekeeperUserId' => $keeper->id])->assertOk();
        $this->postJson($scoring.'/freeze')->assertOk();
        $this->assertDatabaseCount('scorecards', 0);
        $this->postJson($scoring.'/scorecards')->assertOk()->assertJsonPath('data.created', 1);
        $card = $entry->scorecards()->sole();
        Sanctum::actingAs($keeper);
        $this->postJson($scoring."/scorecards/{$card->id}/holes/{$hole}", ['strokes' => 4])->assertCreated();
        $this->assertDatabaseHas('hole_scores', ['scorecard_id' => $card->id, 'recorded_by' => $keeper->id]);
        Sanctum::actingAs($player);
        $this->getJson('/api/me/registrations')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/me/competition-entries')->assertOk()->assertJsonCount(1, 'data.data');
    }

    public function test_historical_cards_cancellations_and_guest_payments_survive_conversion(): void
    {
        $guest = Guest::create(['first_name' => 'Test', 'last_name' => 'Invité', 'gender' => 'MALE', 'current_handicap' => 12]);
        $identity = ['guest_id' => $guest->id, 'origin' => 'GUEST', 'handicap_event' => 12, 'category' => 'SECOND_SERIES'];
        $old = $this->event->registrations()->create($identity + ['status' => 'CANCELLED',
            'cancelled_at' => now(), 'cancelled_by' => $this->admin->id, 'payment_status' => 'PAID', 'payment_amount' => 150]);
        $current = $this->event->registrations()->create($identity + ['status' => 'CONFIRMED',
            'active_key' => 'g:'.$guest->id, 'payment_status' => 'PENDING_PAYMENT', 'payment_amount' => 150, 'invited_at' => now()]);
        $config = TournamentScoringConfig::create(['tournament_id' => $this->event->id, 'golf_course_id' => $this->event->golf_course_id]);
        $card = $config->scorecards()->create(['registration_id' => $old->id]);
        $original = $this->event->registrations()->orderBy('id')->get()->toArray();
        $this->postJson($this->base.'/convert-to-competition', $this->payload)->assertOk();
        $this->assertSame($original, $this->event->registrations()->orderBy('id')->get()->toArray());
        $this->assertDatabaseCount('scorecards', 1);
        $this->assertSame($old->id, (int) $card->refresh()->registration_id);
        $this->assertNull($card->competition_entry_id);
        $this->assertDatabaseCount('competition_entries', 2);
        $entry = $this->event->competitionEntries()->notCancelled()->sole();
        $this->assertSame($guest->id, (int) $entry->guest_id);
        $this->assertSame('PENDING', $entry->status);
        $this->assertSame($current->payment_status, $entry->payment_status);
        $this->assertSame('150.00', $entry->payment_amount);
        $this->assertDatabaseHas('competition_entries', ['guest_id' => $guest->id, 'status' => 'CANCELLED', 'payment_status' => 'PAID']);
    }

    public function test_a_failed_import_leaves_no_partial_competition(): void
    {
        foreach (['PAID', 'INVALID'] as $payment) {
            $player = User::factory()->create(['role' => 'PLAYER']);
            $this->event->registrations()->create(['user_id' => $player->id, 'origin' => 'PLAYER',
                'active_key' => 'u:'.$player->id, 'status' => 'CONFIRMED', 'handicap_event' => 8,
                'category' => 'FIRST_SERIES', 'payment_status' => $payment]);
        }
        $this->postJson($this->base.'/convert-to-competition', $this->payload)->assertUnprocessable();
        $this->assertNull($this->event->refresh()->competition_format);
        $this->assertNull($this->event->ends_at);
        $this->assertDatabaseCount('registrations', 2);
        $this->assertDatabaseCount('competition_entries', 0);
        $this->assertDatabaseMissing('audit_events', ['action' => 'competition.converted']);
    }

    public function test_only_admin_can_preview_and_confirm_and_missing_data_blocks_changes(): void
    {
        $path = $this->base.'/convert-to-competition';
        foreach (['PLAYER', 'SCOREKEEPER'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role, 'status' => 'ACTIVE']));
            $this->getJson($this->base.'/conversion-preview')->assertForbidden();
            $this->postJson($path, $this->payload)->assertForbidden();
        }
        Sanctum::actingAs($this->admin);
        $this->postJson($path, ['confirmed' => false] + $this->payload)->assertUnprocessable();
        $this->postJson($path, ['endsAt' => null] + $this->payload)->assertUnprocessable();
        $this->event->update(['golf_course_id' => null]);
        $this->postJson($path, $this->payload)->assertUnprocessable();
        $this->assertNull($this->event->refresh()->competition_format);
        $this->assertDatabaseCount('competition_entries', 0);
    }
}
