<?php

namespace Tests\Feature;

use App\Jobs\SendLeCercleAnnouncement;
use App\Jobs\SendRegistrationEmail;
use App\Mail\LeCercleAnnouncement;
use App\Mail\TournamentRegistrationEmail;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\RegistrationEmailDelivery;
use App\Models\Tournament;
use App\Models\User;
use App\Services\RegistrationEmails;
use App\Services\RegistrationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use RuntimeException;
use Tests\TestCase;

class RegistrationEmailTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo(now()->setDate(2026, 12, 8)->setTime(10, 0));
        Mail::fake();
    }

    public function test_player_registration_queues_one_french_email_and_redelivery_cannot_send_it_twice(): void
    {
        config(['features.le_cercle' => true]);
        Queue::fake();
        $player = $this->user();
        $player->forceFill(['le_cercle_subscribed_at' => now()])->save();
        $tournament = $this->tournament();
        $url = "/api/tournaments/{$tournament->id}/registrations";

        $this->actingAs($player)->withHeader('Accept-Language', 'en')->postJson($url)->assertCreated();
        $this->postJson($url)->assertUnprocessable();
        Queue::assertPushed(SendRegistrationEmail::class, 1);
        Queue::assertNotPushed(SendLeCercleAnnouncement::class);
        Mail::assertNothingSent();

        $job = Queue::pushed(SendRegistrationEmail::class)->sole();
        $job->handle();
        $job->handle();
        Mail::assertSent(TournamentRegistrationEmail::class, 1);
        Mail::assertNotSent(LeCercleAnnouncement::class);
        $email = Mail::sent(TournamentRegistrationEmail::class)->sole();
        $this->assertTrue($email->hasTo($player->email));
        $this->assertSame('fr', $email->locale);
        $email->assertSeeInText('Bonjour Amina L’Écuyer')
            ->assertSeeInText('Tournoi : Open APEX')
            ->assertSeeInText('10 décembre 2026')
            ->assertSeeInText('Statut de l’inscription : Confirmée');
        $this->assertStringNotContainsString($player->email, DB::table('registration_email_deliveries')->value('payload'));
        $this->assertNotNull(RegistrationEmailDelivery::sole()->sent_at);
    }

    public function test_managed_competition_notifies_request_confirmation_and_cancellation_only_once_each(): void
    {
        $player = $this->user();
        $admin = $this->user(User::ROLE_ADMIN);
        $tournament = $this->tournament(managed: true);
        $entryId = $this->actingAs($player)->postJson("/api/competitions/{$tournament->id}/entries", $this->entryPayload())
            ->assertCreated()->assertJsonPath('data.status', 'PENDING_PAYMENT')->json('data.id');

        $url = "/api/admin/competitions/{$tournament->id}/entries/{$entryId}";
        $this->actingAs($admin)->patchJson($url.'/payment', ['paymentStatus' => 'PAID'])->assertOk();
        $this->patchJson($url.'/payment', ['paymentStatus' => 'PAID'])->assertOk();
        $this->deleteJson($url)->assertOk();
        $this->deleteJson($url)->assertUnprocessable();

        $messages = Mail::sent(TournamentRegistrationEmail::class);
        $this->assertCount(3, $messages);
        $messages[0]->assertSeeInText('Statut de l’inscription : En attente de paiement');
        $messages[1]->assertSeeInText('Un administrateur a validé votre inscription.');
        $messages[2]->assertSeeInText('Statut de l’inscription : Annulée');
        $this->assertTrue($messages->every(fn ($mail) => $mail->hasTo($player->email)));
        $this->assertDatabaseHas('competition_entries', ['id' => $entryId, 'status' => 'CANCELLED']);
    }

    public function test_legacy_admin_add_and_cancellation_are_delivery_events_but_self_cancellation_is_not(): void
    {
        $player = $this->user();
        $admin = $this->user(User::ROLE_ADMIN);
        $tournament = $this->tournament();
        $entry = $this->actingAs($admin)->postJson("/api/admin/tournaments/{$tournament->id}/participants", ['userId' => $player->id])
            ->assertCreated()->json('data.id');
        $this->deleteJson("/api/registrations/{$entry}")->assertOk();

        $entry = $this->actingAs($player)->postJson("/api/tournaments/{$tournament->id}/registrations")->assertCreated()->json('data.id');
        $this->deleteJson("/api/registrations/{$entry}")->assertOk();
        $messages = Mail::sent(TournamentRegistrationEmail::class);
        $this->assertCount(3, $messages);
        $messages[0]->assertSeeInText('Un administrateur a validé votre inscription.');
        $messages[1]->assertSeeInText('Un administrateur a annulé votre inscription.');
        $messages[2]->assertSeeInText('Votre inscription a bien été enregistrée');
    }

    public function test_an_admin_cancelling_a_tournament_sends_one_cancellation_per_affected_entry(): void
    {
        $tournament = $this->tournament(managed: true);
        $first = $this->user();
        $second = $this->user();
        foreach ([$first, $second] as $player) {
            $this->actingAs($player)->postJson("/api/competitions/{$tournament->id}/entries", $this->entryPayload())->assertCreated();
        }
        Mail::fake();
        $admin = $this->user(User::ROLE_ADMIN);
        $url = "/api/admin/competitions/{$tournament->id}/lifecycle";
        $this->actingAs($admin)->patchJson($url, ['action' => 'cancel'])->assertOk();
        $this->patchJson($url, ['action' => 'cancel'])->assertConflict();

        Mail::assertSentCount(2);
        foreach ([$first, $second] as $player) {
            Mail::sent(TournamentRegistrationEmail::class, fn ($mail) => $mail->hasTo($player->email))
                ->sole()->assertSeeInText('Statut de l’inscription : Annulée');
        }
    }

    public function test_mail_failure_is_logged_and_does_not_block_registration_or_confirmation(): void
    {
        $tournament = $this->tournament(managed: true);
        $player = $this->user();
        $admin = $this->user(User::ROLE_ADMIN);
        Log::spy();
        Mail::shouldReceive('to')->twice()->andThrow(new RuntimeException('SMTP unavailable'));

        $entry = $this->actingAs($player)->postJson("/api/competitions/{$tournament->id}/entries", $this->entryPayload())
            ->assertCreated()->json('data.id');
        $this->actingAs($admin)->patchJson("/api/admin/competitions/{$tournament->id}/entries/{$entry}/payment", ['paymentStatus' => 'PAID'])
            ->assertOk();
        $this->assertDatabaseHas('competition_entries', ['id' => $entry, 'status' => 'CONFIRMED']);
        $this->assertSame(2, RegistrationEmailDelivery::whereNotNull('failed_at')->count());
        Log::shouldHaveReceived('error')->withArgs(fn ($message, $context) => $message === 'Échec de l’envoi d’un email d’inscription.' && isset($context['delivery_id'])
        )->twice();

        foreach (RegistrationEmailDelivery::all() as $delivery) {
            (new SendRegistrationEmail($delivery->id))->handle();
        }
    }

    public function test_queue_failure_leaves_a_committed_email_available_for_recovery(): void
    {
        Log::spy();
        Queue::shouldReceive('connection')->once()->andThrow(new RuntimeException('Queue unavailable'));
        $tournament = $this->tournament();
        $entry = $this->actingAs($this->user())->postJson("/api/tournaments/{$tournament->id}/registrations")
            ->assertCreated()->json('data.id');
        $delivery = RegistrationEmailDelivery::sole();
        $this->assertNull($delivery->queue_reserved_at);
        $this->assertDatabaseHas('registrations', ['id' => $entry, 'status' => 'CONFIRMED']);
        Log::shouldHaveReceived('error')->with('Échec de la mise en file d’un email d’inscription.', [
            'delivery_id' => $delivery->id, 'error_type' => RuntimeException::class,
        ])->once();

        Queue::fake();
        app(RegistrationEmails::class)->retryPending();
        app(RegistrationEmails::class)->retryPending();
        Queue::assertPushed(SendRegistrationEmail::class, 1);
        Queue::pushed(SendRegistrationEmail::class)->sole()->handle();
        Mail::assertSent(TournamentRegistrationEmail::class, 1);
    }

    public function test_rolled_back_registration_never_queues_an_email(): void
    {
        Queue::fake();
        $player = $this->user();
        $tournament = $this->tournament();

        DB::beginTransaction();
        app(RegistrationService::class)->register($player, (string) $tournament->id);
        DB::rollBack();

        Queue::assertNothingPushed();
        $this->assertDatabaseCount('registration_email_deliveries', 0);
        $this->assertDatabaseCount('registrations', 0);
    }

    private function user(string $role = User::ROLE_PLAYER): User
    {
        return User::factory()->create([
            'first_name' => 'Amina', 'last_name' => 'L’Écuyer',
            'role' => $role, 'status' => 'ACTIVE', 'current_handicap' => 9,
        ]);
    }

    private function tournament(bool $managed = false): Tournament
    {
        $attributes = [
            'name' => 'Open APEX', 'date' => now()->addDays(2), 'location' => 'Rabat',
            'course_name' => 'Parcours de test', 'registration_opens_at' => now()->subDay(),
            'registration_closes_at' => now()->addDay(), 'entry_fee' => $managed ? 120 : 0,
            'max_participants' => 10, 'status' => Tournament::STATUS_INSCRIPTIONS_OUVERTES,
        ];
        if ($managed) {
            $club = Club::create(['name' => 'Club APEX', 'city' => 'Rabat', 'address' => 'Adresse de test', 'status' => 'ACTIVE']);
            $course = GolfCourse::create([
                'name' => 'Parcours de test', 'club_id' => $club->id, 'location' => 'Rabat',
                'number_of_holes' => 18, 'is_active' => true,
            ]);
            $attributes += [
                'club_id' => $club->id, 'golf_course_id' => $course->id,
                'competition_format' => 'STABLEFORD', 'competition_state' => 'PUBLISHED',
                'ends_at' => now()->addDays(2)->addHours(5),
                'competition_rules' => [
                    'approval' => true, 'waitlist' => false, 'conditions' => 'Conditions du comité',
                    'categories' => [['name' => 'Série ouverte', 'min' => 0, 'max' => 54]],
                    'official' => false, 'source' => null,
                ],
            ];
        }

        return Tournament::create($attributes);
    }

    private function entryPayload(): array
    {
        return ['handicap' => 9, 'acceptConditions' => true];
    }
}
