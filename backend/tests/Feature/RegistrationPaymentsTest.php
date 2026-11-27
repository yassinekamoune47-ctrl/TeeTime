<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class RegistrationPaymentsTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
    }

    public function test_legacy_paid_entry_can_fail_retry_and_be_waived_with_an_audited_reason(): void
    {
        $event = $this->tournament();
        $player = $this->user('Player');
        $admin = $this->user('Admin', User::ROLE_ADMIN);
        $register = "/api/tournaments/{$event->id}/registrations";
        $entry = $this->actingAs($player)->postJson($register)->assertCreated()
            ->assertJsonPath('data.status', 'PENDING_PAYMENT')->assertJsonPath('data.paymentAmount', 120.5)->json('data.id');
        $this->postJson($register)->assertUnprocessable();
        $this->getJson("/api/tournaments/{$event->id}")->assertOk()
            ->assertJsonPath('data.registeredCount', 0)->assertJsonPath('data.isRegistered', true);
        $url = "/api/admin/registrations/{$entry}/payment";
        $this->patchJson($url, ['paymentStatus' => 'WAIVED', 'reason' => 'Refusé'])->assertForbidden();
        $this->actingAs($admin)->patchJson($url, ['paymentStatus' => 'PAYMENT_FAILED'])->assertOk()
            ->assertJsonPath('data.status', 'PAYMENT_FAILED');
        $this->patchJson($url, ['paymentStatus' => 'PENDING_PAYMENT'])->assertOk()
            ->assertJsonPath('data.status', 'PENDING_PAYMENT');
        $this->patchJson($url, ['paymentStatus' => 'WAIVED', 'reason' => '   '])
            ->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->patchJson($url, ['paymentStatus' => 'WAIVED', 'reason' => 'Invitation du comité'])
            ->assertOk()->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.paymentStatus', 'WAIVED');
        $this->patchJson($url, ['paymentStatus' => 'WAIVED', 'reason' => 'Répétition'])->assertOk();
        $this->patchJson($url, ['paymentStatus' => 'PAYMENT_FAILED'])->assertUnprocessable();
        $audit = AuditEvent::where('action', 'registration.fee_waived')->sole();
        $this->assertSame('Invitation du comité', $audit->metadata['reason']);
        $this->assertSame($admin->id, $audit->actor_id);
        $this->assertSame('PENDING_PAYMENT', $audit->metadata['previousStatus']);
        $this->assertSame('CONFIRMED', $audit->metadata['status']);
        $this->assertSame(2, AuditEvent::where('action', 'registration.payment_changed')->count());
        $this->actingAs($player)->getJson('/api/me/registrations')->assertOk()->assertJsonPath('data.0.paymentStatus', 'WAIVED');
    }

    public function test_admin_invitation_offline_payment_and_csv_filters_keep_existing_legacy_records(): void
    {
        $event = $this->tournament();
        $player = $this->user('Invited Player');
        $historic = $this->user('Historic Player');
        $event->registrations()->create([
            'user_id' => $historic->id, 'status' => 'CONFIRMED', 'origin' => 'PLAYER',
            'handicap_event' => 9, 'category' => 'FIRST_SERIES', 'active_key' => 'user:'.$historic->id,
        ]);
        $admin = $this->user('Admin', User::ROLE_ADMIN);
        $base = "/api/admin/tournaments/{$event->id}";
        $entry = $this->actingAs($admin)->postJson($base.'/participants', ['userId' => $player->id])
            ->assertCreated()->assertJsonPath('data.status', 'INVITED')->json('data.id');
        $this->getJson($base.'/registrations?status=INVITED')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson($base.'/registrations?paymentStatus=UNTRACKED')->assertOk()
            ->assertJsonPath('data.0.status', 'CONFIRMED')->assertJsonPath('data.0.paymentAmount', null);
        $this->patchJson("/api/admin/registrations/{$entry}/payment", ['paymentStatus' => 'PAID'])
            ->assertOk()->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.paymentStatus', 'PAID');
        $csv = $this->get($base.'/participants.csv?paymentStatus=PAID')->assertOk()->streamedContent();
        $this->assertStringContainsString('Statut du paiement', $csv);
        $this->assertStringContainsString('Invited Player', $csv);
        $this->assertStringContainsString(';PAID;120.50', $csv);
        $this->assertStringNotContainsString('Historic Player', $csv);
        $this->actingAs($player)->get($base.'/participants.csv')->assertForbidden();
    }

    public function test_free_tournament_is_immediately_confirmed_and_does_not_allow_a_waiver(): void
    {
        $event = $this->tournament(fee: 0);
        $entry = $this->actingAs($this->user('Player'))->postJson("/api/tournaments/{$event->id}/registrations")
            ->assertCreated()->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.paymentStatus', 'NOT_REQUIRED')->json('data.id');
        $this->actingAs($this->user('Admin', User::ROLE_ADMIN))
            ->patchJson("/api/admin/registrations/{$entry}/payment", ['paymentStatus' => 'WAIVED', 'reason' => 'Sans objet'])
            ->assertUnprocessable();
    }

    public function test_managed_confirmation_requires_settlement_and_capacity_is_enforced_under_the_tournament_lock(): void
    {
        $event = $this->tournament(managed: true);
        $player = $this->user('Player');
        $invitee = $this->user('Invitee');
        $admin = $this->user('Admin', User::ROLE_ADMIN);
        $base = "/api/admin/competitions/{$event->id}/entries";
        $entry = $this->actingAs($player)->postJson("/api/competitions/{$event->id}/entries", ['handicap' => 9, 'acceptConditions' => true])
            ->assertCreated()->assertJsonPath('data.status', 'PENDING_PAYMENT')->json('data.id');
        $this->postJson($base, ['userId' => $invitee->id])->assertForbidden();
        $this->patchJson($base.'/'.$entry.'/payment', ['paymentStatus' => 'PAID'])->assertForbidden();
        $this->actingAs($admin)->patchJson($base.'/'.$entry, ['status' => 'CONFIRMED'])->assertUnprocessable();
        $invite = $this->postJson($base, ['userId' => $invitee->id])
            ->assertCreated()->assertJsonPath('data.participants.1.status', 'INVITED')->json('data.participants.1.id');
        $this->patchJson($base.'/'.$invite.'/payment', ['paymentStatus' => 'PAID'])
            ->assertOk()->assertJsonPath('data.participants.1.status', 'CONFIRMED');
        $this->patchJson($base.'/'.$entry.'/payment', ['paymentStatus' => 'WAIVED', 'reason' => 'Invitation APEX'])
            ->assertUnprocessable();
        $this->deleteJson($base.'/'.$invite)->assertOk();
        $this->patchJson($base.'/'.$entry.'/payment', ['paymentStatus' => 'WAIVED', 'reason' => 'Invitation APEX'])
            ->assertOk()->assertJsonPath('data.participants.0.status', 'CONFIRMED');
        $csv = $this->get("/api/admin/tournaments/{$event->id}/participants.csv?paymentStatus=WAIVED")->assertOk()->streamedContent();
        $this->assertStringContainsString(';WAIVED;120.50', $csv);
        $this->assertStringNotContainsString('Invitee', $csv);
        $this->actingAs($player)->getJson('/api/me/competition-entries')->assertOk()
            ->assertJsonPath('data.data.0.paymentStatus', 'WAIVED');
    }

    public function test_managed_free_event_confirms_immediately_even_with_paid_approval_enabled(): void
    {
        $event = $this->tournament(fee: 0, managed: true);
        $this->actingAs($this->user('Player'))->postJson("/api/competitions/{$event->id}/entries", ['handicap' => 9, 'acceptConditions' => true])
            ->assertCreated()->assertJsonPath('data.status', 'CONFIRMED')->assertJsonPath('data.paymentStatus', 'NOT_REQUIRED');
    }

    private function user(string $name, string $role = User::ROLE_PLAYER): User
    {
        return User::factory()->create([
            'name' => $name, 'first_name' => $name, 'role' => $role, 'status' => 'ACTIVE', 'current_handicap' => 9,
        ]);
    }

    private function tournament(float $fee = 120.5, bool $managed = false): Tournament
    {
        $attributes = [
            'name' => 'Open APEX', 'location' => 'Rabat', 'course_name' => 'Parcours A',
            'date' => now()->addDays(5), 'registration_opens_at' => now()->subDay(), 'registration_closes_at' => now()->addDay(),
            'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES, 'entry_fee' => $fee, 'max_participants' => $managed ? 1 : 10,
        ];
        if ($managed) {
            $club = Club::create(['name' => 'Club APEX', 'city' => 'Rabat', 'address' => 'Adresse', 'status' => 'ACTIVE']);
            $course = GolfCourse::create(['club_id' => $club->id, 'name' => 'Parcours A', 'location' => 'Rabat', 'is_active' => true]);
            $attributes += [
                'club_id' => $club->id, 'golf_course_id' => $course->id, 'competition_format' => 'STABLEFORD',
                'competition_state' => 'PUBLISHED', 'ends_at' => now()->addDays(6),
                'competition_rules' => [
                    'approval' => true, 'waitlist' => false, 'conditions' => 'Règlement', 'official' => false, 'source' => null,
                    'categories' => [['name' => 'Série A', 'min' => 0, 'max' => 54]],
                ],
            ];
        }

        return Tournament::create($attributes);
    }
}
