<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\Membership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MembershipCatalogManagementTest extends TestCase
{
    use RefreshDatabase;

    private function clubOwnedBy(User $owner, string $name): Club
    {
        return Club::create([
            'name' => $name, 'city' => 'Rabat', 'address' => 'Rabat', 'owner_id' => $owner->id, 'status' => 'ACTIVE',
        ]);
    }

    public function test_catalog_is_dedicated_and_managers_can_only_manage_their_own_club(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $managerA = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $managerB = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $clubA = $this->clubOwnedBy($managerA, 'Royal Golf de Rabat');
        $clubB = $this->clubOwnedBy($managerB, 'Golf d’Anfa');

        $createdA = $this->actingAs($managerA)->postJson('/api/memberships/add', [
            'title' => 'Mensuel A', 'description' => 'Tarif propre au club A', 'price' => 200, 'durationMonths' => 1,
        ])->assertCreated()->assertJsonPath('data.club.id', (string) $clubA->id)->json('data.id');
        $createdB = $this->actingAs($managerB)->postJson('/api/memberships/add', [
            'title' => 'Mensuel B', 'description' => 'Tarif propre au club B', 'price' => 300, 'durationMonths' => 1,
        ])->assertCreated()->assertJsonPath('data.club.id', (string) $clubB->id)->json('data.id');

        $this->actingAs($managerA)->getJson('/api/membership-catalog')->assertOk()
            ->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $createdA)
            ->assertJsonPath('data.0.price', 200)->assertJsonPath('clubs.0.id', (string) $clubA->id);
        $adminCatalog = $this->actingAs($admin)->getJson('/api/membership-catalog')->assertOk();
        $this->assertContains((string) $createdA, array_column($adminCatalog->json('data'), 'id'));
        $this->assertContains((string) $createdB, array_column($adminCatalog->json('data'), 'id'));
        $this->assertContains((string) $clubA->id, array_column($adminCatalog->json('clubs'), 'id'));
        $this->assertContains((string) $clubB->id, array_column($adminCatalog->json('clubs'), 'id'));

        $this->actingAs($admin)->postJson('/api/memberships/add', [
            'clubId' => $clubA->id, 'title' => 'Admin offer', 'price' => 99, 'durationMonths' => 3,
        ])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'price' => 99])->assertForbidden();
        $this->deleteJson("/api/memberships/{$createdA}")->assertForbidden();

        $this->actingAs($managerA)->patchJson('/api/memberships/update', ['id' => $createdA, 'price' => 225, 'durationMonths' => 3])
            ->assertOk()->assertJsonPath('data.durationMonths', 3);
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'clubId' => $clubB->id, 'price' => 226])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdB, 'price' => 1])->assertForbidden();
        $this->postJson('/api/memberships/add', [
            'clubId' => $clubB->id, 'title' => 'Intrusion', 'price' => 1, 'durationMonths' => 3,
        ])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'status' => 'SUSPENDED'])->assertOk();

        $this->actingAs($managerA)->getJson('/api/membership-catalog')->assertOk()->assertJsonPath('data.0.status', 'SUSPENDED');
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))->getJson('/api/membership-catalog')->assertForbidden();
        $this->assertDatabaseHas('memberships', ['id' => $createdA, 'club_id' => $clubA->id, 'price' => '225.00', 'duration_months' => 3, 'status' => 'SUSPENDED']);
        $this->assertDatabaseHas('memberships', ['id' => $createdB, 'club_id' => $clubB->id, 'price' => '300.00', 'duration_months' => 1, 'status' => 'ACTIVE']);
    }

    public function test_a_club_may_use_any_duration_in_range_not_only_the_default_ones(): void
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = $this->clubOwnedBy($manager, 'Golf de Marrakech');
        $this->actingAs($manager);

        // A custom duration outside the 1/3/6/12/24 defaults is accepted.
        $id = $this->postJson('/api/memberships/add', ['title' => 'Saison 9 mois', 'price' => 4500, 'durationMonths' => 9])
            ->assertCreated()->assertJsonPath('data.durationMonths', 9)->json('data.id');
        $this->postJson('/api/memberships/add', ['title' => 'Formule 2 mois', 'price' => 900, 'durationMonths' => 2])->assertCreated();

        // Out of range and duplicates per club stay rejected.
        $this->postJson('/api/memberships/add', ['title' => 'Zéro', 'price' => 10, 'durationMonths' => 0])->assertUnprocessable()->assertJsonValidationErrors('durationMonths');
        $this->postJson('/api/memberships/add', ['title' => 'Trop long', 'price' => 10, 'durationMonths' => Membership::DURATION_MAX + 1])->assertUnprocessable()->assertJsonValidationErrors('durationMonths');
        $this->postJson('/api/memberships/add', ['title' => 'Doublon', 'price' => 10, 'durationMonths' => 9])->assertUnprocessable()->assertJsonValidationErrors('durationMonths');

        // A custom duration is selectable for members and subscriptions.
        $this->getJson('/api/club-subscriptions/formulas')->assertOk()->assertJsonFragment(['durationMonths' => 9]);
        $member = $this->postJson('/api/club-members', ['lastName' => 'Idrissi', 'firstName' => 'Nabil', 'gender' => 'MALE', 'phone' => '0611223344', 'status' => 'ACTIF', 'membershipId' => $id])
            ->assertCreated()->assertJsonPath('data.membershipDurationMonths', 9)->json('data.id');
        $this->assertNotNull($member);

        // Deactivating hides it from the member picker without deleting it.
        $this->patchJson('/api/memberships/update', ['id' => $id, 'status' => 'SUSPENDED'])->assertOk();
        $picker = $this->getJson('/api/club-members')->assertOk()->json('membershipTypes');
        $this->assertNotContains(9, array_column($picker, 'durationMonths'));
    }
}
