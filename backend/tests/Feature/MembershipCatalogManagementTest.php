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
            'title' => 'Annuel A', 'description' => 'Tarif propre au club A', 'price' => 1200, 'durationMonths' => 12,
        ])->assertCreated()->assertJsonPath('data.club.id', (string) $clubA->id)->json('data.id');
        $this->postJson('/api/memberships/add', [
            'title' => 'Deux ans A', 'price' => 2200, 'durationMonths' => 24,
        ])->assertCreated();
        $createdB = $this->actingAs($managerB)->postJson('/api/memberships/add', [
            'title' => 'Annuel B', 'description' => 'Tarif propre au club B', 'price' => 1500, 'durationMonths' => 12,
        ])->assertCreated()->assertJsonPath('data.club.id', (string) $clubB->id)->json('data.id');

        $this->actingAs($managerA)->getJson('/api/membership-catalog')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('data.0.id', (string) $createdA)
            ->assertJsonPath('clubs.0.id', (string) $clubA->id);
        $adminCatalog = $this->actingAs($admin)->getJson('/api/membership-catalog')->assertOk();
        $this->assertContains((string) $createdA, array_column($adminCatalog->json('data'), 'id'));
        $this->assertContains((string) $createdB, array_column($adminCatalog->json('data'), 'id'));
        $this->assertContains((string) $clubA->id, array_column($adminCatalog->json('clubs'), 'id'));
        $this->assertContains((string) $clubB->id, array_column($adminCatalog->json('clubs'), 'id'));

        $this->actingAs($admin)->postJson('/api/memberships/add', [
            'clubId' => $clubA->id, 'title' => 'Admin offer', 'price' => 99, 'durationMonths' => 12,
        ])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'price' => 99])->assertForbidden();
        $this->deleteJson("/api/memberships/{$createdA}")->assertForbidden();

        $this->actingAs($managerA)->patchJson('/api/memberships/update', ['id' => $createdA, 'price' => 1250, 'durationMonths' => 12])
            ->assertOk()->assertJsonPath('data.durationMonths', 12)->assertJsonPath('data.price', 1250);
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'clubId' => $clubB->id, 'price' => 226])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdB, 'price' => 1])->assertForbidden();
        $this->postJson('/api/memberships/add', [
            'clubId' => $clubB->id, 'title' => 'Intrusion', 'price' => 1, 'durationMonths' => 24,
        ])->assertForbidden();
        $this->patchJson('/api/memberships/update', ['id' => $createdA, 'status' => 'SUSPENDED'])->assertOk();

        $this->actingAs($managerA)->getJson('/api/membership-catalog')->assertOk()->assertJsonPath('data.0.status', 'SUSPENDED');
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))->getJson('/api/membership-catalog')->assertForbidden();
        $this->assertDatabaseHas('memberships', ['id' => $createdA, 'club_id' => $clubA->id, 'price' => '1250.00', 'duration_months' => 12, 'status' => 'SUSPENDED']);
        $this->assertDatabaseHas('memberships', ['id' => $createdB, 'club_id' => $clubB->id, 'price' => '1500.00', 'duration_months' => 12, 'status' => 'ACTIVE']);
    }

    public function test_only_twelve_and_twenty_four_months_can_be_created_or_selected_while_legacy_rows_remain(): void
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = $this->clubOwnedBy($manager, 'Golf de Marrakech');
        $this->actingAs($manager);

        foreach ([12, 24] as $months) {
            $id = $this->postJson('/api/memberships/add', ['title' => "Formule {$months}", 'price' => 4500, 'durationMonths' => $months])
                ->assertCreated()->assertJsonPath('data.durationMonths', $months)->json('data.id');
            $this->patchJson('/api/memberships/update', ['id' => $id, 'price' => 4600, 'durationMonths' => $months])
                ->assertOk()->assertJsonPath('data.durationMonths', $months)->assertJsonPath('data.price', 4600);
        }

        foreach ([1, 3, 6, 13, 23, 25] as $months) {
            $this->postJson('/api/memberships/add', ['title' => "Refus {$months}", 'price' => 1, 'durationMonths' => $months])
                ->assertUnprocessable()->assertJsonValidationErrors('durationMonths');
        }

        $legacy = Membership::create(['club_id' => $club->id, 'title' => 'Ancienne formule', 'price' => 500, 'duration_months' => 3, 'status' => 'ACTIVE']);
        $this->patchJson('/api/memberships/update', ['id' => $legacy->id, 'durationMonths' => 6])
            ->assertUnprocessable()->assertJsonValidationErrors('durationMonths');
        $this->getJson('/api/club-subscriptions/formulas')->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonFragment(['durationMonths' => 12])->assertJsonFragment(['durationMonths' => 24]);
        $this->postJson('/api/memberships/all', ['page' => 0, 'size' => 100])->assertOk()->assertJsonMissing(['durationMonths' => 3]);
        $this->assertDatabaseHas('memberships', ['id' => $legacy->id, 'duration_months' => 3, 'price' => 500]);
    }
}
