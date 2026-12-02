<?php

namespace Tests\Feature;

use App\Models\Tournament;
use App\Models\User;
use Database\Seeders\ApexDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class ApexDemoSeederTest extends TestCase
{
    use RefreshDatabase;

    public function test_demo_supports_the_mvp_scenario_after_a_clean_install(): void
    {
        $this->assertSame('sqlite', DB::getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $this->seed(ApexDemoSeeder::class);
        $this->assertDatabaseCount('users', 7);
        $this->assertDatabaseCount('guests', 2);
        $this->assertDatabaseCount('tournaments', 5);

        $tournaments = Tournament::with('golfCourse')->get()->keyBy('name');
        $open = $tournaments['APEX Demo — Open'];
        $full = $tournaments['APEX Demo — Full'];
        $closed = $tournaments['APEX Demo — Inscriptions clôturées'];
        $finished = $tournaments['APEX Demo — Terminé'];
        $draft = $tournaments['APEX Demo — Brouillon'];
        foreach ($tournaments as $tournament) {
            $this->assertSame($tournament->club_id, $tournament->golfCourse->club_id);
            $this->assertGreaterThan(0, (float) $tournament->entry_fee);
            $this->assertGreaterThan(0, $tournament->max_participants);
            $this->assertTrue($tournament->registration_opens_at->lt($tournament->registration_closes_at));
            $this->assertTrue($tournament->registration_closes_at->lte($tournament->date));
        }
        $this->postJson('/api/tournaments/public-search', ['view' => 'upcoming'])->assertOk()->assertJsonCount(3, 'data');
        $this->postJson('/api/tournaments/public-search', ['view' => 'finished'])->assertOk()->assertJsonPath('data.0.id', (string) $finished->id);
        $this->getJson("/api/tournaments/{$draft->id}")->assertNotFound();
        $this->assertSame($full->max_participants, $full->confirmedRegistrations()->count());
        $this->assertSame(['FIRST_SERIES', 'SECOND_SERIES'], $full->registrations()->orderBy('handicap_event')->pluck('category')->all());

        $token = $this->postJson('/api/login', [
            'email' => 'apex-demo-player-spare@example.test', 'password' => ApexDemoSeeder::PASSWORD,
        ])->assertOk()->json('token');
        auth()->forgetGuards();
        $this->withToken($token)->postJson("/api/tournaments/{$full->id}/registrations")->assertUnprocessable();
        $this->postJson("/api/tournaments/{$closed->id}/registrations")->assertUnprocessable();
        $id = $this->postJson("/api/tournaments/{$open->id}/registrations")->assertCreated()
            ->assertJsonPath('data.category', 'SECOND_SERIES')->json('data.id');
        $this->postJson("/api/tournaments/{$open->id}/registrations")->assertUnprocessable();
        $this->postJson("/api/registrations/{$id}/cancel")->assertOk()->assertJsonPath('data.status', 'CANCELLED');

        $admin = User::where('email', 'apex-demo-admin@example.test')->firstOrFail();
        $this->assertSame(User::ROLE_ADMIN, $admin->normalizedRole());
        $this->actingAs($admin)->get("/api/admin/tournaments/{$full->id}/participants.csv")->assertOk();
    }

    public function test_demo_seed_is_rejected_in_production(): void
    {
        $previous = $this->app->environment();
        $this->app->instance('env', 'production');
        try {
            $this->expectException(\RuntimeException::class);
            $this->expectExceptionMessage('Le jeu de démonstration APEX est réservé');
            $this->app->call([new ApexDemoSeeder, 'run']);
        } finally {
            $this->app->instance('env', $previous);
            $this->assertDatabaseCount('users', 0);
            $this->assertDatabaseCount('tournaments', 0);
        }
    }
}
