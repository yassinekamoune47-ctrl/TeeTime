<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscriptionPayment;
use App\Models\Membership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ClubPaymentManagementTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{0: User, 1: Club, 2: ClubMember, 3: string} manager, club, member, subscription id */
    private function managerWithSubscription(string $lastName = 'Amrani', string $price = '1200.00'): array
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = Club::create(['name' => 'Club '.$manager->id, 'city' => 'Rabat', 'address' => 'Rabat', 'owner_id' => $manager->id, 'status' => 'ACTIVE']);
        $member = ClubMember::create(['club_id' => $club->id, 'last_name' => $lastName, 'first_name' => 'Test', 'status' => 'ACTIF']);
        $membership = Membership::create(['club_id' => $club->id, 'title' => 'Formule '.$club->id, 'duration_months' => 12, 'price' => $price, 'status' => 'ACTIVE']);
        $subscription = $this->actingAs($manager)->postJson('/api/club-subscriptions', [
            'clubMemberId' => $member->id,
            'membershipId' => $membership->id,
            'startDate' => now()->toDateString(),
            'dueDates' => [['dueDate' => now()->toDateString(), 'amount' => $price]],
        ])->assertCreated();

        return [$manager, $club, $member, $subscription->json('data.id')];
    }

    /** 1x1 PNG built from bytes, so tests do not depend on the GD extension. */
    private function png(string $name): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
    }

    public function test_a_payment_is_recorded_as_a_draft_then_validated_to_comptabilise(): void
    {
        [$manager, $club, $member, $subscriptionId] = $this->managerWithSubscription();

        $created = $this->actingAs($manager)->postJson('/api/club-payments', [
            'clubSubscriptionId' => $subscriptionId,
            'amount' => '400.00',
            'method' => 'ESPECES',
        ])->assertCreated()
            ->assertJsonPath('data.status', ClubSubscriptionPayment::STATUS_DRAFT)
            ->assertJsonPath('data.method', 'ESPECES')
            ->assertJsonPath('data.paidAt', null)
            ->assertJsonPath('data.memberName', 'Test Amrani');
        $paymentId = $created->json('data.id');

        // A draft is held against the balance but leaves the member unpaid.
        $this->getJson("/api/club-members/{$member->id}")->assertOk()
            ->assertJsonPath('data.settlement.paymentStatus', 'UNPAID')
            ->assertJsonPath('data.settlement.paidAmount', 0)
            ->assertJsonPath('data.settlement.pendingAmount', 400)
            ->assertJsonPath('data.settlement.remainingAmount', 800);

        $this->patchJson("/api/club-payments/{$paymentId}/mark-paid")->assertOk()
            ->assertJsonPath('data.status', ClubSubscriptionPayment::STATUS_POSTED);
        $this->patchJson("/api/club-payments/{$paymentId}/mark-paid")->assertStatus(409);

        $this->getJson("/api/club-members/{$member->id}")->assertOk()
            ->assertJsonPath('data.settlement.paymentStatus', 'PARTIAL')
            ->assertJsonPath('data.settlement.paidAmount', 400)
            ->assertJsonPath('data.settlement.pendingAmount', 0)
            ->assertJsonPath('data.subscriptions.0.paymentStatus', 'PARTIAL')
            ->assertJsonCount(1, 'data.subscriptions.0.payments');

        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '800.00', 'method' => 'VIREMENT'])->assertCreated();
        $second = ClubSubscriptionPayment::where('amount', '800.00')->firstOrFail();
        $this->patchJson("/api/club-payments/{$second->id}/mark-paid")->assertOk();
        $this->getJson("/api/club-members/{$member->id}")->assertOk()
            ->assertJsonPath('data.settlement.paymentStatus', 'PAID')
            ->assertJsonPath('data.settlement.remainingAmount', 0);

        $this->getJson('/api/club-payments')->assertOk()
            ->assertJsonPath('totals.paid', 1200)->assertJsonPath('totals.pending', 0);
        $this->assertDatabaseHas('audit_events', ['action' => 'club.payment.confirm']);
        $this->assertSame($club->id, ClubSubscriptionPayment::firstOrFail()->club_id);
    }

    public function test_a_payment_cannot_exceed_what_is_left_on_the_subscription(): void
    {
        [$manager, , , $subscriptionId] = $this->managerWithSubscription('Bennani');

        $this->actingAs($manager)->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '1300.00'])
            ->assertUnprocessable()->assertJsonValidationErrors('amount');

        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '1200.00'])->assertCreated();
        // The first draft already claims the whole subscription.
        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '1.00'])
            ->assertUnprocessable()->assertJsonValidationErrors('amount');
        $this->assertSame(1, ClubSubscriptionPayment::count());
    }

    public function test_method_detail_is_required_for_autre_and_an_attachment_stays_private(): void
    {
        Storage::fake('local');
        [$manager, , , $subscriptionId] = $this->managerWithSubscription('Chraibi');

        $this->actingAs($manager)->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '100.00', 'method' => 'AUTRE'])
            ->assertUnprocessable()->assertJsonValidationErrors('methodDetail');
        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '100.00', 'method' => 'BITCOIN'])
            ->assertUnprocessable()->assertJsonValidationErrors('method');

        $created = $this->post('/api/club-payments', [
            'clubSubscriptionId' => $subscriptionId,
            'amount' => '250.00',
            'method' => 'AUTRE',
            'methodDetail' => 'Mandat postal',
            'reference' => 'MP-2026-01',
            'attachment' => $this->png('recu.png'),
        ])->assertCreated()
            ->assertJsonPath('data.methodDetail', 'Mandat postal')
            ->assertJsonPath('data.reference', 'MP-2026-01')
            ->assertJsonPath('data.attachment.type', 'image');
        $paymentId = $created->json('data.id');

        $path = ClubSubscriptionPayment::findOrFail($paymentId)->attachment_path;
        $this->assertNotNull($path);
        Storage::disk('local')->assertExists($path);
        $this->get("/api/club-payments/{$paymentId}/attachment")->assertOk()->assertHeader('Cache-Control', 'no-store, private');

        // Another club's manager sees neither the payment nor its attachment.
        [$otherManager] = $this->managerWithSubscription('Daoudi');
        $this->actingAs($otherManager)->get("/api/club-payments/{$paymentId}/attachment")->assertNotFound();
        $this->getJson('/api/club-payments')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_only_a_draft_can_be_discarded(): void
    {
        [$manager, , , $subscriptionId] = $this->managerWithSubscription('Idrissi');
        $draft = $this->actingAs($manager)->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '300.00'])
            ->assertCreated()->json('data.id');
        $posted = $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '300.00'])
            ->assertCreated()->json('data.id');
        $this->patchJson("/api/club-payments/{$posted}/mark-paid")->assertOk();

        $this->deleteJson("/api/club-payments/{$posted}")->assertStatus(409);
        $this->deleteJson("/api/club-payments/{$draft}")->assertOk();
        $this->assertDatabaseMissing('club_subscription_payments', ['id' => $draft]);
        // Discarding the draft frees its share of the balance again.
        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '900.00'])->assertCreated();
    }

    public function test_the_dialog_options_list_members_with_their_open_balances(): void
    {
        [$manager, , $member, $subscriptionId] = $this->managerWithSubscription('Jebli');
        $this->actingAs($manager)->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '200.00'])->assertCreated();

        $this->getJson('/api/club-payments/options?search=Jebli')->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', (string) $member->id)
            ->assertJsonPath('data.0.fullName', 'Test Jebli')
            ->assertJsonPath('data.0.subscriptions.0.id', (string) $subscriptionId)
            ->assertJsonPath('data.0.subscriptions.0.totalPrice', 1200)
            ->assertJsonPath('data.0.subscriptions.0.remainingAmount', 1000)
            ->assertJsonPath('data.0.subscriptions.0.paymentStatus', 'UNPAID')
            ->assertJsonPath('methods.0', 'ESPECES');

        $this->getJson('/api/club-payments/options?search=Inconnu')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_a_player_cannot_reach_the_payment_endpoints(): void
    {
        [, , , $subscriptionId] = $this->managerWithSubscription('Kabbaj');
        $player = User::factory()->create(['role' => User::ROLE_PLAYER]);

        $this->actingAs($player)->getJson('/api/club-payments')->assertForbidden();
        $this->getJson('/api/club-payments/options')->assertForbidden();
        $this->postJson('/api/club-payments', ['clubSubscriptionId' => $subscriptionId, 'amount' => '10.00'])->assertForbidden();
    }
}
