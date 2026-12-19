<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\ClubMember;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ResponsibleManagementTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        return User::factory()->create(['role' => User::ROLE_ADMIN]);
    }

    private function club(string $name, ?User $owner = null): Club
    {
        return Club::create([
            'name' => $name,
            'city' => 'Rabat',
            'address' => 'Rabat',
            'owner_id' => $owner?->id,
            'status' => 'ACTIVE',
            'logo_url' => '/logos/'.$name.'.png',
        ]);
    }

    private function managerPayload(int $clubId, array $overrides = []): array
    {
        return array_replace([
            'clubId' => $clubId,
            'firstName' => 'Sara',
            'lastName' => 'El Amrani',
            'email' => 'sara.responsible@example.com',
            'phone' => '+212 600 123 456',
            'temporaryPassword' => 'TeeTime-2026-Temp!',
        ], $overrides);
    }

    public function test_admin_can_list_responsibles_with_their_club_and_filter_them(): void
    {
        $admin = $this->admin();
        $first = User::factory()->create([
            'role' => User::ROLE_CLUB_MANAGER, 'first_name' => 'Sara', 'last_name' => 'Amrani',
            'email' => 'sara@example.com', 'status' => User::STATUS_ACTIVE,
        ]);
        $firstClub = $this->club('Club Nord', $first);
        $second = User::factory()->create([
            'role' => User::ROLE_MANAGER, 'first_name' => 'Youssef', 'last_name' => 'Bennani',
            'email' => 'youssef@example.com', 'status' => User::STATUS_SUSPENDED,
        ]);
        $secondClub = $this->club('Club Sud', $second);

        $response = $this->actingAs($admin)->getJson('/api/admin/responsibles')
            ->assertOk()->assertJsonCount(2, 'data.items');

        $this->assertSame('Club Nord', $response->json('data.items.0.club.name'));
        $this->assertSame('/logos/Club Nord.png', $response->json('data.items.0.club.logoURL'));
        $this->assertSame((string) $firstClub->id, $response->json('data.items.0.club.id'));
        $this->assertSame('MANAGER', $response->json('data.items.0.role'));

        $this->getJson('/api/admin/responsibles?search=youssef')->assertOk()
            ->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.email', 'youssef@example.com');
        $this->getJson('/api/admin/responsibles?status=SUSPENDED')->assertOk()
            ->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.club.name', 'Club Sud');
        $this->getJson('/api/admin/responsibles?clubId='.$secondClub->id)->assertOk()
            ->assertJsonCount(1, 'data.items')->assertJsonPath('data.items.0.email', 'youssef@example.com');
        $clubsResponse = $this->getJson('/api/admin/responsibles')->assertOk();
        $assignableClubs = array_column($clubsResponse->json('data.clubs'), 'name');
        $this->assertContains('Club Nord', $assignableClubs);
        $this->assertContains('Club Sud', $assignableClubs);
    }

    public function test_admin_can_create_update_suspend_reset_and_reassign_a_responsible(): void
    {
        $admin = $this->admin();
        $firstClub = $this->club('Club Atlantique');
        $secondClub = $this->club('Club Atlas');

        $created = $this->actingAs($admin)->postJson('/api/admin/responsibles', $this->managerPayload($firstClub->id))
            ->assertCreated()->assertJsonPath('data.club.name', 'Club Atlantique')
            ->assertJsonPath('data.email', 'sara.responsible@example.com');
        $id = $created->json('data.id');
        $responsible = User::findOrFail($id);

        $this->assertSame(User::ROLE_CLUB_MANAGER, $responsible->role);
        $this->assertSame($responsible->id, $firstClub->fresh()->owner_id);
        $this->assertTrue(password_verify('TeeTime-2026-Temp!', $responsible->password));

        $this->postJson('/api/admin/responsibles', $this->managerPayload($firstClub->id, [
            'email' => 'other@example.com',
        ]))->assertStatus(409);

        $this->putJson('/api/admin/responsibles/'.$id, [
            'firstName' => 'Sara Updated', 'lastName' => 'Amrani', 'phone' => '+212 600 999 888',
        ])->assertOk()->assertJsonPath('data.firstName', 'Sara Updated')
            ->assertJsonPath('data.club.name', 'Club Atlantique');
        $this->assertSame('Sara Updated Amrani', $responsible->fresh()->name);

        $token = $responsible->createToken('manager-session')->plainTextToken;
        $this->patchJson('/api/admin/responsibles/'.$id.'/status', ['status' => User::STATUS_SUSPENDED])
            ->assertOk()->assertJsonPath('data.status', User::STATUS_SUSPENDED);
        $this->assertSame(0, $responsible->tokens()->count());
        $this->app['auth']->forgetGuards();
        $this->withToken($token)->getJson('/api/auth/me')->assertUnauthorized();
        $this->actingAs($admin);

        $this->postJson('/api/admin/responsibles/'.$id.'/reset-password', [
            'temporaryPassword' => 'Another-Temp-2026!',
        ])->assertOk();
        $this->assertTrue(password_verify('Another-Temp-2026!', $responsible->fresh()->password));

        $this->patchJson('/api/admin/responsibles/'.$id.'/club', ['clubId' => $secondClub->id])
            ->assertOk()->assertJsonPath('data.club.name', 'Club Atlas');
        $this->assertNull($firstClub->fresh()->owner_id);
        $this->assertSame($responsible->id, $secondClub->fresh()->owner_id);
    }

    public function test_reassigning_to_a_club_that_already_has_a_responsible_is_rejected(): void
    {
        $admin = $this->admin();
        $first = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $second = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $firstClub = $this->club('Club A', $first);
        $secondClub = $this->club('Club B', $second);

        $this->actingAs($admin)->patchJson('/api/admin/responsibles/'.$first->id.'/club', [
            'clubId' => $secondClub->id,
        ])->assertStatus(409);
        $this->assertSame($first->id, $firstClub->fresh()->owner_id);
        $this->assertSame($second->id, $secondClub->fresh()->owner_id);
    }

    public function test_non_admins_cannot_manage_responsibles(): void
    {
        $club = $this->club('Club Privé');
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club->update(['owner_id' => $manager->id]);
        $payload = $this->managerPayload($club->id, ['email' => 'forbidden@example.com']);

        $this->getJson('/api/admin/responsibles')->assertUnauthorized();
        $this->actingAs($manager)->getJson('/api/admin/responsibles')->assertForbidden();
        $this->actingAs($manager)->postJson('/api/admin/responsibles', $payload)->assertForbidden();
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))
            ->getJson('/api/admin/responsibles')->assertForbidden();
        $this->assertDatabaseMissing('users', ['email' => 'forbidden@example.com']);
    }

    public function test_manager_dashboard_returns_only_assigned_club_identity_and_data(): void
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = $this->club('Club Unique', $manager);
        ClubMember::create(['club_id' => $club->id, 'last_name' => 'Local', 'first_name' => 'Member', 'status' => 'ACTIF']);

        $otherManager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $otherClub = $this->club('Club Étranger', $otherManager);
        ClubMember::create(['club_id' => $otherClub->id, 'last_name' => 'Secret', 'first_name' => 'Member', 'status' => 'ACTIF']);

        $response = $this->actingAs($manager)->getJson('/api/dashboard/manager')->assertOk();
        $response->assertJsonPath('data.club.id', (string) $club->id)
            ->assertJsonPath('data.club.name', 'Club Unique')
            ->assertJsonPath('data.kpis.totalMembers', 1);
        $this->assertStringNotContainsString('Club Étranger', $response->getContent());
        $this->assertStringNotContainsString('Secret', $response->getContent());
    }
}
