<?php

namespace Tests\Feature;

use App\Models\GolfCourse;
use App\Models\User;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminPlanningTest extends TestCase
{
    use RefreshDatabase;

    public function test_admin_manages_drafts_and_players_can_only_book_published_capacity(): void
    {
        $this->seed(DatabaseSeeder::class);
        $admin = User::where('email', 'admin@teetime.com')->firstOrFail();
        $player = User::where('email', 'player@teetime.com')->firstOrFail();
        $secondPlayer = User::factory()->create(['role' => User::ROLE_PLAYER, 'status' => 'ACTIVE']);
        $course = GolfCourse::whereHas('timeSlots')->firstOrFail();
        $dates = array_slice($course->openDatesInWindow(), 0, 2);
        $date = $dates[0];
        $planning = '/api/admin/planning';
        $list = $planning.'?courseId='.$course->id.'&date='.$date;
        $public = '/api/time-slots/course?courseId='.$course->id.'&date='.$date;
        $batch = ['courseId' => $course->id, 'dates' => $dates, 'times' => ['10:17', '10:27'], 'capacity' => 2];

        $this->getJson($planning.'/catalog')->assertUnauthorized();
        $this->actingAs($player)->postJson($planning, $batch)->assertForbidden();
        $this->actingAs($admin)->getJson($planning.'/catalog')->assertOk();
        $this->postJson($planning, $batch)->assertCreated()->assertJsonPath('data.count', 4);
        $this->postJson($planning, $batch)->assertUnprocessable();

        $slot = $course->timeSlots()->where('start_time', $date.' 10:17:00')->firstOrFail();
        $other = $course->timeSlots()->where('start_time', $date.' 10:27:00')->firstOrFail();
        $this->getJson($list)->assertOk()->assertJsonFragment(['id' => $slot->id, 'status' => 'DRAFT']);
        $this->getJson($public)->assertOk()->assertJsonMissing(['id' => (string) $slot->id]);
        $this->actingAs($player)->postJson('/api/reservations/add', ['timeSlotId' => $slot->id])->assertUnprocessable();

        $this->actingAs($admin)->putJson($planning.'/'.$other->id, [
            'date' => $date, 'time' => '10:28', 'capacity' => 3, 'closed' => false,
        ])->assertNoContent();
        $this->assertSame(3, $other->fresh()->max_players);
        $this->deleteJson($planning.'/'.$other->id)->assertNoContent();
        $publication = ['courseId' => $course->id, 'ids' => [$slot->id]];
        $this->postJson($planning.'/publish', $publication)->assertUnprocessable();
        $this->postJson($planning.'/publish', $publication + ['authorized' => true])->assertOk();
        $this->getJson($public)->assertOk()->assertJsonFragment(['id' => (string) $slot->id, 'maxPlayers' => 2]);

        $payload = ['timeSlotId' => $slot->id, 'numberOfPlayers' => 2];
        $reservation = $this->actingAs($player)->postJson('/api/reservations/add', $payload)->assertCreated()->json('data.reservationId');
        $this->postJson('/api/reservations/add', $payload)->assertUnprocessable()
            ->assertJsonPath('message', 'Vous avez déjà une réservation active pour ce départ.');
        $this->actingAs($secondPlayer)->postJson('/api/reservations/add', $payload, ['Accept-Language' => 'fr'])->assertUnprocessable()
            ->assertJsonPath('message', 'Ce départ est complet.');
        $this->actingAs($admin)->putJson('/api/reservations/update-status', [
            'id' => $reservation, 'status' => 'ACCEPTED',
        ])->assertOk();
        $this->getJson($list)->assertOk()->assertJsonFragment(['id' => $slot->id, 'status' => 'FULL']);
        $this->putJson($planning.'/'.$slot->id, ['date' => $date, 'time' => '10:18', 'capacity' => 2, 'closed' => false])->assertUnprocessable();
        $this->deleteJson($planning.'/'.$slot->id)->assertUnprocessable();
        $this->actingAs($player)->patchJson('/api/reservations/'.$reservation.'/cancel')->assertOk();
        $this->getJson($public)->assertOk()->assertJsonFragment(['id' => (string) $slot->id, 'bookedPlayers' => 0]);
        $this->actingAs($admin)->getJson($list)->assertOk()->assertJsonFragment(['id' => $slot->id, 'status' => 'PUBLISHED']);

        $closable = $course->timeSlots()->where('start_time', $dates[1].' 10:17:00')->firstOrFail();
        $this->postJson($planning.'/publish', ['courseId' => $course->id, 'ids' => [$closable->id], 'authorized' => true])->assertOk();
        $this->putJson($planning.'/'.$closable->id, ['date' => $dates[1], 'time' => '10:17', 'capacity' => 2, 'closed' => true])->assertNoContent();
        $this->getJson($planning.'?courseId='.$course->id.'&date='.$dates[1])->assertOk()->assertJsonFragment(['id' => $closable->id, 'status' => 'CLOSED']);
        $this->actingAs($player)->postJson('/api/reservations/add', ['timeSlotId' => $closable->id])->assertUnprocessable();
    }
}
