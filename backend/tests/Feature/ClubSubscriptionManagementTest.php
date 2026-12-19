<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\ClubSubscriptionDueDate;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ClubSubscriptionManagementTest extends TestCase
{
    use RefreshDatabase;

    private function managerWithMember(string $lastName = 'Golfer'): array
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = Club::create(['name' => 'Club '.$manager->id, 'city' => 'Rabat', 'address' => 'Rabat', 'owner_id' => $manager->id, 'status' => 'ACTIVE']);
        $member = ClubMember::create(['club_id' => $club->id, 'last_name' => $lastName, 'first_name' => 'Test', 'status' => 'ACTIF']);

        return [$manager, $club, $member];
    }

    private function payload(ClubMember $member, array $overrides = []): array
    {
        return array_replace([
            'clubMemberId' => $member->id,
            'periodicity' => 'MONTHLY',
            'totalPrice' => '1200.00',
            'startDate' => now()->toDateString(),
            'endDate' => now()->addMonthsNoOverflow(3)->toDateString(),
            'dueDates' => [
                ['dueDate' => now()->toDateString(), 'amount' => '400.00'],
                ['dueDate' => now()->addMonthNoOverflow()->toDateString(), 'amount' => '800.00'],
            ],
        ], $overrides);
    }

    public function test_manager_can_create_view_search_filter_and_paginate_own_club_subscriptions(): void
    {
        [$manager, $club, $member] = $this->managerWithMember('Amrani');
        [, $otherClub, $otherMember] = $this->managerWithMember('Autre');
        $subscription = $this->actingAs($manager)->postJson('/api/club-subscriptions', $this->payload($member))
            ->assertCreated()->assertJsonPath('data.memberName', 'Test Amrani')->assertJsonPath('data.clubId', (string) $club->id)
            ->assertJsonPath('data.periodicity', 'MONTHLY')->assertJsonPath('data.status', 'ACTIVE')
            ->assertJsonCount(2, 'data.dueDates');
        $id = $subscription->json('data.id');

        $this->getJson('/api/club-subscriptions?search=Amrani&periodicity=MONTHLY&status=ACTIVE&page=1&perPage=1')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('pagination.total', 1);
        $this->getJson('/api/club-subscriptions/members?search=Amrani')
            ->assertOk()->assertJsonPath('data.0.clubId', (string) $club->id);
        $this->getJson('/api/club-subscriptions?clubId='.$otherClub->id)->assertUnprocessable();
        $this->getJson('/api/club-subscriptions/members?clubId='.$otherClub->id)->assertUnprocessable();
        $this->getJson("/api/club-subscriptions/{$id}")->assertOk()->assertJsonPath('data.clubName', $club->name);
        $this->getJson('/api/club-subscriptions')->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseHas('club_subscriptions', ['id' => $id, 'club_id' => $club->id, 'club_member_id' => $member->id]);
        $this->assertDatabaseMissing('club_subscriptions', ['club_id' => $otherClub->id, 'club_member_id' => $otherMember->id]);
        $this->assertDatabaseMissing('club_subscription_due_dates', ['club_subscription_id' => $id, 'payment_status' => 'PAID']);
    }

    public function test_admin_can_manage_subscriptions_across_clubs_and_choose_members_globally(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        [, $firstClub, $firstMember] = $this->managerWithMember('Alpha');
        [, $secondClub, $secondMember] = $this->managerWithMember('Beta');
        $first = $this->actingAs($admin)->postJson('/api/club-subscriptions', $this->payload($firstMember, ['periodicity' => 'YEARLY']))
            ->assertCreated()->assertJsonPath('data.periodicity', 'YEARLY');
        $second = $this->postJson('/api/club-subscriptions', $this->payload($secondMember, ['periodicity' => 'YEARLY']))
            ->assertCreated()->assertJsonPath('data.clubId', (string) $secondClub->id);
        $this->putJson('/api/club-subscriptions/'.$second->json('data.id'), $this->payload($secondMember, ['periodicity' => 'MONTHLY']))
            ->assertOk()->assertJsonPath('data.periodicity', 'MONTHLY')->assertJsonPath('data.clubId', (string) $secondClub->id);

        $this->getJson('/api/club-subscriptions')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/club-subscriptions?clubId='.$secondClub->id)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/club-subscriptions/members?clubId='.$secondClub->id)->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseHas('club_subscriptions', ['club_member_id' => $firstMember->id, 'club_id' => $firstClub->id, 'periodicity' => 'YEARLY']);
        $this->getJson('/api/club-subscriptions/'.$first->json('data.id'))->assertOk()->assertJsonPath('data.clubId', (string) $firstClub->id);
    }

    public function test_manager_cannot_read_or_modify_another_clubs_subscription_and_other_roles_are_denied(): void
    {
        [$manager] = $this->managerWithMember();
        [, , $member] = $this->managerWithMember('Private');
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $id = $this->actingAs($admin)->postJson('/api/club-subscriptions', $this->payload($member))->assertCreated()->json('data.id');

        $this->actingAs($manager)->getJson("/api/club-subscriptions/{$id}")->assertNotFound();
        $this->putJson("/api/club-subscriptions/{$id}", $this->payload($member))->assertNotFound();
        $this->postJson('/api/club-subscriptions', $this->payload($member))->assertNotFound();
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))->getJson('/api/club-subscriptions')->assertForbidden();
    }

    public function test_validation_rejects_invalid_dates_price_periodicity_and_due_dates(): void
    {
        [$manager, , $member] = $this->managerWithMember();
        $this->actingAs($manager)->postJson('/api/club-subscriptions', [])->assertUnprocessable()
            ->assertJsonValidationErrors(['clubMemberId', 'periodicity', 'totalPrice', 'startDate', 'endDate', 'dueDates']);
        $this->postJson('/api/club-subscriptions', $this->payload($member, [
            'endDate' => now()->toDateString(), 'totalPrice' => '0', 'periodicity' => 'WEEKLY', 'dueDates' => [],
        ]))->assertUnprocessable()->assertJsonValidationErrors(['endDate', 'totalPrice', 'periodicity', 'dueDates']);
        $this->assertDatabaseCount('club_subscriptions', 0);
    }

    public function test_update_appends_a_revision_and_keeps_every_expected_due_date_version(): void
    {
        [$manager, , $member] = $this->managerWithMember();
        $id = $this->actingAs($manager)->postJson('/api/club-subscriptions', $this->payload($member))->assertCreated()->json('data.id');
        $updated = $this->putJson("/api/club-subscriptions/{$id}", $this->payload($member, [
            'periodicity' => 'YEARLY', 'totalPrice' => '1500.00',
            'dueDates' => [['dueDate' => now()->addDays(2)->toDateString(), 'amount' => '1500.00']],
        ]))->assertOk()->assertJsonPath('data.periodicity', 'YEARLY')->assertJsonCount(1, 'data.dueDates')->assertJsonCount(1, 'data.history');

        $this->assertSame(2, $updated->json('data.scheduleVersion'));
        $this->assertSame('MONTHLY', $updated->json('data.history.0.snapshot.periodicity'));
        $this->assertDatabaseCount('club_subscription_revisions', 1);
        $this->assertDatabaseCount('club_subscription_due_dates', 3);
        $this->assertCount(2, ClubSubscriptionDueDate::where('club_subscription_id', $id)->where('schedule_version', 1)->get());

        $this->actingAs($manager)->postJson('/api/club-subscriptions', $this->payload($member, [
            'startDate' => now()->addYear()->toDateString(),
            'endDate' => now()->addYear()->addMonthsNoOverflow(3)->toDateString(),
        ]))->assertCreated();
        $this->assertDatabaseCount('club_subscriptions', 2);
        $this->assertDatabaseHas('club_subscriptions', ['id' => $id, 'total_price' => '1500.00']);
    }

    public function test_statuses_and_expiration_filter_use_configured_threshold(): void
    {
        [$manager, $club, $member] = $this->managerWithMember();
        config(['club_subscriptions.expiring_soon_days' => 7]);
        $rows = [
            ['periodicity' => 'MONTHLY', 'startDate' => now()->subMonth()->toDateString(), 'endDate' => now()->subDay()->toDateString()],
            ['periodicity' => 'MONTHLY', 'endDate' => now()->addDays(3)->toDateString()],
            ['periodicity' => 'YEARLY', 'endDate' => now()->addDays(20)->toDateString()],
            ['periodicity' => 'YEARLY', 'startDate' => now()->addDay()->toDateString(), 'endDate' => now()->addYear()->toDateString()],
        ];
        $expected = ['EXPIRED', 'EXPIRING_SOON', 'ACTIVE', 'UPCOMING'];
        foreach ($rows as $index => $row) {
            $payload = $this->payload($member, [
                'periodicity' => $row['periodicity'],
                'startDate' => $row['startDate'] ?? now()->toDateString(),
                'endDate' => $row['endDate'],
                'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => '100.00']],
            ]);
            $id = $this->actingAs($manager)->postJson('/api/club-subscriptions', $payload)->assertCreated()->json('data.id');
            $this->assertSame($expected[$index], ClubSubscription::findOrFail($id)->currentStatus());
        }

        $this->getJson('/api/club-subscriptions?status=EXPIRED&expiresFrom='.now()->subDays(2)->toDateString().'&expiresTo='.now()->toDateString())
            ->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame($club->id, $member->club_id);
    }
}
