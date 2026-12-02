<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

class CompetitionManagementTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private Club $club;
    private GolfCourse $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 11, 20)->setTime(10, 0));
        $this->admin = $this->user('ADMIN');
        $this->club = Club::create(['name' => 'Club de test', 'city' => 'Rabat', 'address' => 'Adresse de test']);
        $this->course = GolfCourse::create([
            'name' => 'Parcours de test', 'club_id' => $this->club->id, 'location' => 'Rabat',
            'number_of_holes' => 18, 'is_active' => true,
        ]);
    }

    public function test_competition_deletion_preserves_entries_and_removes_empty_events(): void
    {
        $empty = $this->create();
        $protected = $this->create(['name' => 'Protected competition']);
        $this->patchJson("/api/admin/competitions/{$protected}/lifecycle", ['action' => 'publish'])->assertOk();
        $player = $this->user();
        $entry = $this->actingAs($player)->postJson("/api/competitions/{$protected}/entries", [
            'handicap' => 9, 'acceptConditions' => true,
        ])->assertCreated()->json('data.id');
        $this->deleteJson("/api/admin/competitions/{$empty}")->assertForbidden();
        $this->deleteJson("/api/admin/competitions/{$protected}/entries/{$entry}")->assertForbidden();

        $protectedUrl = "/api/admin/competitions/{$protected}";
        $this->actingAs($this->admin);
        $protectedToken = $this->getJson($protectedUrl."/deletion-preview")->assertOk()->assertJsonPath("data.registrationCount", 1)->json("data.token");
        $this->deleteJson($protectedUrl, ["confirmed" => true, "token" => $protectedToken])->assertConflict();
        $this->deleteJson("/api/admin/competitions/{$protected}/entries/{$entry}")->assertOk();
        $protectedToken = $this->getJson($protectedUrl.'/deletion-preview')->assertOk()->json('data.token');
        $this->deleteJson($protectedUrl, ['confirmed' => true, 'token' => $protectedToken])->assertConflict();
        $this->patchJson($protectedUrl.'/lifecycle', ['action' => 'archive'])->assertOk()->assertJsonPath('data.status', 'ARCHIVE');
        $url = "/api/admin/competitions/{$empty}";
        $token = $this->getJson($url."/deletion-preview")->assertOk()->json("data.token");
        $this->deleteJson($url, ["confirmed" => true, "token" => $token])->assertOk();
        $this->deleteJson("/api/admin/competitions/{$empty}")->assertNotFound();
        $this->getJson('/api/admin/competitions')->assertOk()
            ->assertJsonCount(1, 'data.events.data');
        $this->assertDatabaseHas('competition_entries', ['id' => $entry, 'tournament_id' => $protected, 'status' => 'CANCELLED']);
        $this->assertDatabaseHas('audit_events', ['action' => 'tournament.delete', 'subject_id' => $empty]);
    }

    public function test_archived_managed_competition_keeps_entries_read_only_and_exportable(): void
    {
        $id = $this->create();
        $this->lifecycle($id, 'publish')->assertOk();
        $player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $entry = $this->actingAs($player)->postJson("/api/competitions/{$id}/entries", $this->entry())
            ->assertCreated()->json('data.id');
        $url = "/api/admin/competitions/{$id}";
        $this->lifecycle($id, 'archive')->assertOk();
        $this->getJson($url)->assertOk()->assertJsonPath('data.status', 'ARCHIVE')
            ->assertJsonPath('data.participants.0.id', $entry);
        $this->putJson($url, $this->payload(['name' => 'Autre nom']))->assertConflict();
        $this->deleteJson($url.'/entries/'.$entry)->assertConflict();
        $this->lifecycle($id, 'resume')->assertConflict();
        $csv = $this->get("/api/admin/tournaments/{$id}/participants.csv")->assertOk()->streamedContent();
        $this->assertStringContainsString($player->name, $csv);
        $this->assertDatabaseHas('competition_entries', ['id' => $entry, 'status' => 'CONFIRMED']);
    }

    public function test_managed_competition_creation_checks_moroccan_deadlines_and_date_order(): void
    {
        $url = '/api/admin/competitions';
        $this->actingAs($this->admin);
        $zone = $this->getJson($url)->assertOk()->json('data.timeZone');
        $this->assertGreaterThan(now()->getTimestamp() * 1000, $zone['until']);
        $this->assertNotEmpty($zone['transitions']);
        foreach ([
            [['date' => '2026-11-20T11:00'], 'date', 'La date du tournoi doit être dans le futur.'],
            [['closesAt' => '2026-11-20T11:00'], 'closesAt', 'La date de clôture des inscriptions doit être dans le futur.'],
            [['closesAt' => '2026-11-20T10:59'], 'closesAt', 'La date de clôture des inscriptions doit être dans le futur.'],
            [['opensAt' => '2026-11-21T18:00'], 'closesAt', 'La clôture doit être postérieure à l’ouverture.'],
            [['closesAt' => '2026-11-22T09:01'], 'closesAt', 'La clôture doit précéder ou coïncider avec le début du tournoi.'],
            [['endsAt' => '2026-11-22T09:00'], 'endsAt', 'La fin doit être postérieure au début du tournoi.'],
        ] as [$patch, $field, $message]) {
            $this->postJson($url, $this->payload($patch))->assertUnprocessable()->assertJsonPath("errors.$field.0", $message);
        }
        $this->assertDatabaseCount('tournaments', 0);
        $this->postJson($url, $this->payload(['closesAt' => '2026-11-22T09:00']))->assertCreated();
    }

    public function test_competition_creation_can_atomically_mark_a_test_tournament(): void
    {
        $id = $this->create(['testData' => true]);
        $this->assertDatabaseHas('test_data_markers', ['type' => 'tournaments', 'record_id' => $id]);
        $this->getJson('/api/admin/competitions/'.$id.'/deletion-preview')->assertOk()
            ->assertJsonPath('data.registrationCount', 0)->assertJsonCount(0, 'data.blockers');
    }

    public function test_registration_button_eligibility_matches_the_managed_course_availability(): void
    {
        $id = $this->create();
        $this->lifecycle($id, 'publish')->assertOk();
        $this->actingAs($this->user());
        $url = "/api/tournaments/{$id}";
        $this->getJson($url)->assertOk()->assertJsonPath('data.canRegister', true);
        $this->course->update(['is_active' => false]);
        $this->getJson($url)->assertOk()->assertJsonPath('data.canRegister', false)
            ->assertJsonPath('data.registrationBlockReason', 'Le parcours du tournoi est indisponible.');
        $this->postJson("/api/competitions/{$id}/entries", ['handicap' => 9, 'acceptConditions' => true])->assertUnprocessable();
    }

    public function test_published_competition_supports_capacity_waitlist_departure_and_final_results(): void
    {
        $first = $this->user();
        $second = $this->user();
        $this->actingAs($first)->postJson('/api/admin/competitions', $this->payload())->assertForbidden();
        $id = $this->create(['waitlist' => true]);
        $this->getJson("/api/tournaments/{$id}")->assertNotFound();
        $this->lifecycle($id, 'publish')->assertOk();
        $this->postJson('/api/tournaments/public-search', ['view' => 'open'])->assertOk()->assertJsonPath('data.0.id', $id);
        $this->postJson('/api/tournaments/public-search', ['view' => 'upcoming'])->assertOk()->assertJsonPath('data.0.id', $id);
        $this->postJson('/api/tournaments/public-search', ['view' => 'live'])->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/tournaments/public-search', ['format' => 'STABLEFORD', 'clubId' => $this->club->id, 'date' => '2026-11-22'])
            ->assertOk()->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.remainingPlaces', 1);

        $this->actingAs($first)->postJson("/api/tournaments/{$id}/registrations")->assertNotFound();
        $this->postJson("/api/competitions/{$id}/entries", ['handicap' => 12, 'acceptConditions' => false])->assertUnprocessable();
        $enrolled = $this->postJson("/api/competitions/{$id}/entries", $this->entry())->assertCreated()
            ->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.category', 'Série ouverte')->json('data.id');
        $this->postJson('/api/tournaments/public-search', ['view' => 'open'])->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/tournaments/public-search', [])->assertOk()->assertJsonPath('data.0.remainingPlaces', 0);
        $this->postJson("/api/competitions/{$id}/entries", $this->entry())->assertUnprocessable();
        $this->getJson('/api/me/competition-entries')->assertOk()->assertJsonPath('data.data.0.id', $enrolled);
        $waiting = $this->actingAs($second)->postJson("/api/competitions/{$id}/entries", $this->entry())->assertCreated()
            ->assertJsonPath('data.status', 'WAITLISTED')->json('data.id');

        $this->actingAs($this->admin)->patchJson("/api/admin/competitions/{$id}/entries/{$enrolled}", ['status' => 'REJECTED'])->assertOk();
        $this->assertDatabaseHas('competition_entries', ['id' => $waiting, 'status' => 'CONFIRMED']);
        $this->assertDatabaseHas('notifications', ['user_id' => $second->id, 'title' => 'Inscription au tournoi confirmée']);
        $group = ['round' => 1, 'time' => '2026-11-22T09:15', 'hole' => 1, 'entryIds' => [(int) $waiting]];
        $this->putJson("/api/admin/competitions/{$id}/groups", ['groups' => [$group, $group]])->assertUnprocessable();
        $this->putJson("/api/admin/competitions/{$id}/groups", ['groups' => [$group]])->assertOk();
        $this->getJson("/api/tournaments/{$id}")->assertJsonPath('data.groups.0.size', 1)->assertJsonMissingPath('data.groups.0.entryIds');
        $this->lifecycle($id, 'start')->assertUnprocessable();
        $this->travelTo(now()->setDate(2026, 11, 22)->setTime(8, 30));
        $this->postJson('/api/tournaments/public-search', ['view' => 'live'])->assertOk()->assertJsonPath('data.0.id', $id);
        $this->lifecycle($id, 'start')->assertOk();
        $this->postJson('/api/tournaments/public-search', ['view' => 'live'])->assertJsonPath('data.0.id', $id);
        $results = ['results' => [['rank' => 1, 'score' => '40', 'entryIds' => [(int) $waiting]]]];
        $this->putJson("/api/admin/competitions/{$id}/results", $results)->assertOk();
        $this->getJson("/api/tournaments/{$id}")->assertJsonCount(0, 'data.results');
        $this->lifecycle($id, 'finish')->assertOk();
        $this->lifecycle($id, 'results')->assertOk();
        $this->getJson("/api/tournaments/{$id}")->assertJsonPath('data.results.0.score', '40');
        $this->travelTo(now()->setDate(2026, 11, 23)->setTime(10, 0));
        $this->postJson('/api/tournaments/public-search', ['view' => 'finished'])->assertOk()->assertJsonPath('data.0.id', $id);
    }

    public function test_elapsed_legacy_tournament_with_open_status_is_listed_as_finished(): void
    {
        $id = (string) Tournament::create([
            'name' => 'Compétition historique', 'club_id' => $this->club->id, 'location' => 'Rabat',
            'course_name' => $this->course->name, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
            'date' => now()->subDay(), 'registration_opens_at' => now()->subWeek(),
            'registration_closes_at' => now()->subDays(2), 'max_participants' => 10,
        ])->id;

        $this->postJson('/api/tournaments/public-search', ['view' => 'open'])->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/tournaments/public-search', ['view' => 'finished'])->assertOk()
            ->assertJsonPath('data.0.id', $id)->assertJsonPath('data.0.catalogStatus', Tournament::STATUS_TERMINE)
            ->assertJsonPath('data.0.registrationOpen', false);
    }

    public function test_competition_history_returns_only_the_current_player_with_card_details(): void
    {
        $id = $this->create();
        $this->lifecycle($id, 'publish')->assertOk();
        $first = $this->user();
        $second = $this->user();
        $entry = $this->actingAs($first)->postJson("/api/competitions/{$id}/entries", $this->entry())->assertCreated()->json('data.id');
        $this->actingAs($second)->getJson('/api/me/competition-entries')->assertOk()->assertJsonCount(0, 'data.data');
        $this->actingAs($first)->getJson('/api/me/competition-entries')->assertOk()->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.id', $entry)->assertJsonPath('data.data.0.location', 'Rabat')
            ->assertJsonPath('data.data.0.courseName', $this->course->name)
            ->assertJsonStructure(['data' => ['data' => [['imageUrl', 'createdAt']]]]);
    }

    public function test_private_competitions_require_invitations_and_manual_approval(): void
    {
        $id = $this->create(['private' => true, 'invite' => 'private-test-code', 'approval' => true]);
        $this->lifecycle($id, 'publish')->assertOk();
        $player = $this->user();
        $this->actingAs($player)->getJson("/api/tournaments/{$id}")->assertNotFound();
        $this->postJson('/api/tournaments/public-search', ['format' => 'STABLEFORD'])->assertJsonCount(0, 'data');
        $this->postJson("/api/competitions/{$id}/access", ['code' => 'incorrect'])->assertNotFound();
        $this->postJson("/api/competitions/{$id}/access", ['code' => 'private-test-code'])->assertOk()
            ->assertJsonMissingPath('data.competition_invitation_hash');
        $this->postJson("/api/competitions/{$id}/entries", $this->entry())->assertNotFound();
        $entry = $this->postJson("/api/competitions/{$id}/entries", $this->entry() + ['code' => 'private-test-code'])
            ->assertCreated()->assertJsonPath('data.status', 'PENDING')->json('data.id');

        $this->actingAs($this->admin)->patchJson("/api/admin/competitions/{$id}/entries/{$entry}", ['status' => 'CONFIRMED'])->assertOk();
        $this->lifecycle($id, 'suspend')->assertOk();
        $this->actingAs($this->user())->postJson("/api/competitions/{$id}/entries", $this->entry() + ['code' => 'private-test-code'])->assertUnprocessable();
        $this->lifecycle($id, 'resume')->assertOk();
        $this->actingAs($this->user())->postJson("/api/competitions/{$id}/entries", $this->entry() + ['code' => 'private-test-code'])->assertUnprocessable();
        $this->lifecycle($id, 'cancel')->assertOk();
        $this->assertDatabaseHas('competition_entries', ['id' => $entry, 'status' => 'CANCELLED']);
        $this->assertDatabaseHas('notifications', ['user_id' => $player->id, 'title' => 'Tournoi annulé']);
        $this->assertNotEquals('private-test-code', Tournament::findOrFail($id)->competition_invitation_hash);
    }

    public function test_validates_official_source_course_dates_and_affiche(): void
    {
        Storage::fake('public');
        $this->actingAs($this->admin)->postJson('/api/admin/competitions', $this->payload(['official' => true]))->assertJsonValidationErrors('source');
        $this->postJson('/api/admin/competitions', $this->payload(['endsAt' => '2026-11-22T08:00']))->assertJsonValidationErrors('endsAt');
        $other = Club::create(['name' => 'Autre', 'city' => 'Fès', 'address' => 'Adresse']);
        $this->postJson('/api/admin/competitions', $this->payload(['clubId' => $other->id]))->assertJsonValidationErrors('courseId');
        $this->postJson('/api/admin/competitions', $this->payload(['categories' => [
            ['name' => 'A', 'min' => 0, 'max' => 20], ['name' => 'B', 'min' => 20, 'max' => 54],
        ]]))->assertJsonValidationErrors('categories');
        $path = $this->post('/api/admin/competitions', $this->payload([
            'image' => UploadedFile::fake()->createWithContent('affiche.png', base64_decode(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jgVUAAAAASUVORK5CYII=',
            )),
        ]), ['Accept' => 'application/json'])->assertCreated()->json('data.imageUrl');
        Storage::disk('public')->assertExists(substr($path, strlen('/storage/')));
    }

    private function create(array $patch = []): string
    {
        return $this->actingAs($this->admin)->postJson('/api/admin/competitions', $this->payload($patch))
            ->assertCreated()->json('data.id');
    }

    private function lifecycle(string $id, string $action)
    {
        return $this->actingAs($this->admin)->patchJson("/api/admin/competitions/{$id}/lifecycle", ['action' => $action]);
    }

    private function payload(array $patch = []): array
    {
        return array_replace([
            'name' => 'Tournoi de test', 'description' => 'Description de test', 'clubId' => $this->club->id, 'courseId' => $this->course->id,
            'date' => '2026-11-22T09:00', 'endsAt' => '2026-11-22T15:00', 'opensAt' => '2026-11-20T09:00',
            'closesAt' => '2026-11-21T18:00', 'fee' => '150.50', 'capacity' => 1, 'format' => 'STABLEFORD',
            'official' => false, 'private' => false, 'approval' => false, 'waitlist' => false, 'conditions' => 'Règles du comité de test',
            'categories' => [['name' => 'Série ouverte', 'min' => -10, 'max' => 54]],
        ], $patch);
    }

    private function entry(): array
    {
        return ['handicap' => 12.5, 'acceptConditions' => true];
    }

    private function user(string $role = 'PLAYER'): User
    {
        return User::factory()->create(['role' => $role, 'status' => 'ACTIVE']);
    }
}
