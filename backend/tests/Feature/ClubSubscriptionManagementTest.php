<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\ClubSubscriptionDueDate;
use App\Models\Membership;
use App\Models\User;
use Carbon\CarbonImmutable;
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
        $membership = Membership::firstOrCreate(
            ['club_id' => $member->club_id, 'duration_months' => 3],
            ['title' => 'Test '.$member->id, 'price' => '1200.00', 'status' => 'ACTIVE'],
        );
        return array_replace([
            'clubMemberId' => $member->id,
            'membershipId' => $membership->id,
            'startDate' => now()->toDateString(),
            'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => '1200.00']],
        ], $overrides);
    }

    public function test_manager_can_create_view_search_filter_and_paginate_own_club_subscriptions(): void
    {
        [$manager, $club, $member] = $this->managerWithMember('Amrani');
        [, $otherClub, $otherMember] = $this->managerWithMember('Autre');
        $subscription = $this->actingAs($manager)->postJson('/api/club-subscriptions', $this->payload($member))
            ->assertCreated()->assertJsonPath('data.memberName', 'Test Amrani')->assertJsonPath('data.clubId', (string) $club->id)
            ->assertJsonPath('data.periodicity', 'MONTHLY')->assertJsonPath('data.status', 'ACTIVE')
            ->assertJsonPath('data.totalPrice', 1200)->assertJsonPath('data.durationMonths', 3)
            ->assertJsonCount(1, 'data.dueDates');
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
            ->assertCreated()->assertJsonPath('data.periodicity', 'MONTHLY');
        $second = $this->postJson('/api/club-subscriptions', $this->payload($secondMember, ['periodicity' => 'YEARLY']))
            ->assertCreated()->assertJsonPath('data.clubId', (string) $secondClub->id);
        $this->putJson('/api/club-subscriptions/'.$second->json('data.id'), $this->payload($secondMember, [
            'periodicity' => 'MONTHLY', 'totalPrice' => '1200.00', 'startDate' => now()->toDateString(),
            'endDate' => now()->addMonthsNoOverflow(3)->toDateString(),
        ]))
            ->assertOk()->assertJsonPath('data.periodicity', 'MONTHLY')->assertJsonPath('data.clubId', (string) $secondClub->id);

        $this->getJson('/api/club-subscriptions')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/club-subscriptions?clubId='.$secondClub->id)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/club-subscriptions/members?clubId='.$secondClub->id)->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseHas('club_subscriptions', ['club_member_id' => $firstMember->id, 'club_id' => $firstClub->id, 'periodicity' => 'MONTHLY']);
        $this->getJson('/api/club-subscriptions/'.$first->json('data.id'))->assertOk()->assertJsonPath('data.clubId', (string) $firstClub->id);
    }

    public function test_catalog_formulas_and_subscription_prices_are_isolated_by_club(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        [, $clubA, $memberA] = $this->managerWithMember('Alpha');
        [, $clubB, $memberB] = $this->managerWithMember('Beta');
        $formulaA = Membership::create(['club_id' => $clubA->id, 'title' => '1 mois A', 'price' => '100.00', 'duration_months' => 1, 'status' => 'ACTIVE']);
        Membership::create(['club_id' => $clubA->id, 'title' => 'Inactive A', 'price' => '999.00', 'duration_months' => 12, 'status' => 'SUSPENDED']);
        $formulaB = Membership::create(['club_id' => $clubB->id, 'title' => '1 mois B', 'price' => '250.00', 'duration_months' => 1, 'status' => 'ACTIVE']);

        $this->actingAs($admin)->getJson('/api/club-subscriptions/formulas?clubId='.$clubA->id)
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $formulaA->id)->assertJsonPath('data.0.price', 100);
        $this->getJson('/api/club-subscriptions/formulas?clubId='.$clubB->id)
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $formulaB->id)->assertJsonPath('data.0.price', 250);

        $created = $this->postJson('/api/club-subscriptions', [
            'clubMemberId' => $memberA->id, 'membershipId' => $formulaA->id,
            'startDate' => '2024-01-31',
            'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => '100.00']],
            'totalPrice' => 999999, 'endDate' => now()->addYears(10)->toDateString(),
        ])->assertCreated()->assertJsonPath('data.totalPrice', 100)->assertJsonPath('data.durationMonths', 1)
            ->assertJsonPath('data.startDate', '2024-01-31')->assertJsonPath('data.endDate', '2024-02-29');
        $this->postJson('/api/club-subscriptions', [
            'clubMemberId' => $memberB->id, 'membershipId' => $formulaA->id,
            'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => '100.00']],
        ])->assertUnprocessable();
        $this->assertDatabaseHas('club_subscriptions', ['id' => $created->json('data.id'), 'membership_id' => $formulaA->id, 'total_price' => '100.00', 'duration_months_snapshot' => 1]);
    }

    public function test_catalog_duration_calculates_end_date_without_month_overflow_for_all_supported_terms(): void
    {
        $durations = [1, 3, 6, 12, 24];
        $startDates = ['2023-01-31', '2024-01-31', '2023-02-28', '2024-02-29', '2023-04-30', '2023-12-15'];

        foreach ($durations as $months) {
            [$manager, $club, $member] = $this->managerWithMember('Duration '.$months);
            $formula = Membership::create([
                'club_id' => $club->id, 'title' => 'Formula '.$months, 'price' => '100.00',
                'duration_months' => $months, 'status' => 'ACTIVE',
            ]);
            foreach ($startDates as $startDate) {
                $response = $this->actingAs($manager)->postJson('/api/club-subscriptions', [
                    'clubMemberId' => $member->id, 'membershipId' => $formula->id, 'startDate' => $startDate,
                    'dueDates' => [['dueDate' => $startDate, 'amount' => '100.00']],
                ])->assertCreated();
                $expectedEnd = CarbonImmutable::parse($startDate)->addMonthsNoOverflow($months)->toDateString();
                $this->assertSame($startDate, $response->json('data.startDate'));
                $this->assertSame($expectedEnd, $response->json('data.endDate'), "Unexpected {$months}-month end for {$startDate}");
            }
        }
    }

    public function test_member_detail_keeps_every_assigned_subscription_and_historical_formula_price(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        [, $club, $member] = $this->managerWithMember('History');
        $threeMonths = Membership::create(['club_id' => $club->id, 'title' => 'Trimestre', 'price' => '500.00', 'duration_months' => 3, 'status' => 'ACTIVE']);
        $sixMonths = Membership::create(['club_id' => $club->id, 'title' => 'Semestre', 'price' => '900.00', 'duration_months' => 6, 'status' => 'ACTIVE']);
        $firstResponse = $this->actingAs($admin)->postJson('/api/club-subscriptions', [
            'clubMemberId' => $member->id, 'membershipId' => $threeMonths->id, 'startDate' => '2026-12-21',
            'dueDates' => [['dueDate' => '2026-12-21', 'amount' => '500.00']],
        ])->assertCreated()->assertJsonPath('data.endDate', '2027-03-21');
        $first = $firstResponse->json('data.id');
        $threeMonths->update(['price' => '600.00']);
        $second = $this->postJson('/api/club-subscriptions', [
            'clubMemberId' => $member->id, 'membershipId' => $sixMonths->id, 'startDate' => '2027-03-21',
            'dueDates' => [['dueDate' => '2027-03-21', 'amount' => '900.00']],
        ])->assertCreated()->json('data.id');

        $this->getJson('/api/club-members/'.$member->id)->assertOk()
            ->assertJsonCount(2, 'data.subscriptions')
            ->assertJsonPath('data.subscriptions.0.id', (string) $second)
            ->assertJsonPath('data.subscriptions.0.membershipTitle', 'Semestre')
            ->assertJsonPath('data.subscriptions.0.durationMonths', 6)
            ->assertJsonPath('data.subscriptions.0.totalPrice', 900)
            ->assertJsonPath('data.subscriptions.1.id', (string) $first)
            ->assertJsonPath('data.subscriptions.1.membershipTitle', 'Trimestre')
            ->assertJsonPath('data.subscriptions.1.durationMonths', 3)
            ->assertJsonPath('data.subscriptions.1.totalPrice', 500)
            ->assertJsonPath('data.membershipId', (string) $sixMonths->id)
            ->assertJsonPath('data.membershipPrice', 900);
        $this->assertDatabaseCount('club_subscriptions', 2);
    }

    public function test_inactive_formula_cannot_be_assigned_even_when_its_id_is_known(): void
    {
        [$manager, $club, $member] = $this->managerWithMember();
        $inactive = Membership::create(['club_id' => $club->id, 'title' => 'Inactive', 'price' => '500.00', 'duration_months' => 3, 'status' => 'SUSPENDED']);

        $this->actingAs($manager)->postJson('/api/club-subscriptions', [
            'clubMemberId' => $member->id, 'membershipId' => $inactive->id, 'startDate' => now()->toDateString(),
            'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => '500.00']],
        ])->assertUnprocessable();
        $this->assertDatabaseCount('club_subscriptions', 0);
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
            ->assertJsonValidationErrors(['clubMemberId', 'membershipId', 'startDate', 'dueDates']);
        $this->postJson('/api/club-subscriptions', $this->payload($member, ['dueDates' => []]))
            ->assertUnprocessable()->assertJsonValidationErrors(['dueDates']);
        $this->assertDatabaseCount('club_subscriptions', 0);
    }

    public function test_update_appends_a_revision_and_keeps_every_expected_due_date_version(): void
    {
        [$manager, , $member] = $this->managerWithMember();
        $id = $this->actingAs($manager)->postJson('/api/club-subscriptions', $this->payload($member))->assertCreated()->json('data.id');
        $updated = $this->putJson("/api/club-subscriptions/{$id}", $this->payload($member, [
            'periodicity' => 'YEARLY', 'totalPrice' => '1500.00',
            'startDate' => now()->toDateString(), 'endDate' => now()->addYear()->toDateString(),
            'dueDates' => [['dueDate' => now()->addDays(2)->toDateString(), 'amount' => '1500.00']],
        ]))->assertOk()->assertJsonPath('data.periodicity', 'YEARLY')
            ->assertJsonPath('data.endDate', now()->addMonthsNoOverflow(3)->toDateString())
            ->assertJsonCount(1, 'data.dueDates')->assertJsonCount(1, 'data.history');

        $this->assertSame(2, $updated->json('data.scheduleVersion'));
        $this->assertSame('MONTHLY', $updated->json('data.history.0.snapshot.periodicity'));
        $this->assertDatabaseCount('club_subscription_revisions', 1);
        $this->assertDatabaseCount('club_subscription_due_dates', 2);
        $this->assertCount(1, ClubSubscriptionDueDate::where('club_subscription_id', $id)->where('schedule_version', 1)->get());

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
            ['start_date' => now()->subMonth()->toDateString(), 'end_date' => now()->subDay()->toDateString()],
            ['end_date' => now()->addDays(3)->toDateString()],
            ['end_date' => now()->addDays(20)->toDateString()],
            ['start_date' => now()->addDay()->toDateString(), 'end_date' => now()->addYear()->toDateString()],
        ];
        $expected = ['EXPIRED', 'EXPIRING_SOON', 'ACTIVE', 'UPCOMING'];
        foreach ($rows as $index => $row) {
            $payload = $this->payload($member);
            $id = $this->actingAs($manager)->postJson('/api/club-subscriptions', $payload)->assertCreated()->json('data.id');
            ClubSubscription::whereKey($id)->update($row + ['start_date' => now()->toDateString()]);
            $this->assertSame($expected[$index], ClubSubscription::findOrFail($id)->currentStatus());
        }

        $this->getJson('/api/club-subscriptions?status=EXPIRED&expiresFrom='.now()->subDays(2)->toDateString().'&expiresTo='.now()->toDateString())
            ->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame($club->id, $member->club_id);
    }
}
