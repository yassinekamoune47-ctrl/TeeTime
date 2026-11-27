<?php

namespace Tests\Feature;

use App\Jobs\SendLeCercleAnnouncement;
use App\Mail\LeCercleAnnouncement;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Notification;
use App\Models\Tournament;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\LeCercleService;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\URL;
use Tests\TestCase;

class LeCercleTest extends TestCase
{
    use RefreshDatabase;

    public function test_disabled_newsletter_does_not_enroll_during_authentication_or_subscription(): void
    {
        $this->assertFalse(LeCercleService::enabled());
        Queue::fake();
        Mail::fake();
        $player = User::factory()->create();
        $credentials = ['email' => $player->email, 'password' => 'password', 'leCercle' => true];

        $this->postJson('/api/login', $credentials)->assertOk()->assertJsonStructure(['token']);
        $this->assertNull($player->refresh()->le_cercle_subscribed_at);
        $this->actingAs($player)->postJson('/api/le-cercle/subscribe', ['email' => $player->email])->assertNotFound();
        $this->assertNull($player->refresh()->le_cercle_subscribed_at);

        $player->forceFill(['le_cercle_subscribed_at' => now()])->save();
        $subscribedAt = $player->le_cercle_subscribed_at;
        $this->postJson('/api/login', $credentials)->assertOk();
        $this->assertEquals($subscribedAt, $player->refresh()->le_cercle_subscribed_at);

        $this->postJson('/api/auth/sign-up', [
            'firstName' => 'Alex', 'lastName' => 'Golfer', 'gender' => 'MALE',
            'countryCallingCode' => '+212', 'phoneNumber' => '600000000', 'currentHandicap' => 9,
            'email' => 'disabled@example.test', 'password' => 'Local-Test-123!', 'leCercle' => true,
        ])->assertCreated();
        $this->assertNull(User::where('email', 'disabled@example.test')->sole()->le_cercle_subscribed_at);
        Queue::assertNotPushed(SendLeCercleAnnouncement::class);
        Mail::assertNothingSent();
        Mail::assertNothingQueued();
    }

    public function test_disabled_newsletter_skips_publication_and_previously_queued_delivery(): void
    {
        Queue::fake();
        Mail::fake();
        $subscriber = User::factory()->create(['le_cercle_subscribed_at' => now()]);
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $cercle = app(LeCercleService::class);

        $event = $this->actingAs($admin)->postJson('/api/tournaments', [
            'name' => 'Open', 'location' => 'Rabat', 'courseName' => 'Course', 'entryFee' => 0,
            'date' => now()->addDays(10)->toISOString(), 'maxParticipants' => 10,
            'registrationOpensAt' => now()->addDay()->toISOString(),
            'registrationClosesAt' => now()->addDays(5)->toISOString(),
        ])->assertCreated()->json('data.id');
        $this->putJson('/api/tournaments', ['id' => $event, 'status' => Tournament::STATUS_A_VENIR])
            ->assertOk()->assertJsonPath('data.status', Tournament::STATUS_A_VENIR);
        $this->assertDatabaseHas('audit_events', ['action' => 'tournament.update', 'subject_id' => $event]);

        $this->postJson('/api/clubs', ['name' => 'Golf', 'city' => 'Rabat', 'address' => 'Club address'])->assertCreated();
        $this->assertDatabaseCount('notifications', 0);
        $this->assertDatabaseCount('user_notifications', 0);
        Queue::assertNotPushed(SendLeCercleAnnouncement::class);

        $old = Notification::create(['title' => 'Past announcement', 'message' => 'Queued before disabling']);
        (new SendLeCercleAnnouncement($old->id, $subscriber->id, $cercle->subscriptionVersion($subscriber)))->handle($cercle);
        Mail::assertNothingSent();
        Mail::assertNothingQueued();
    }

    public function test_club_creation_queues_individual_mail_and_unsubscribe_stops_pending_delivery(): void
    {
        config(['features.le_cercle' => true]);
        Queue::fake();
        Mail::fake();
        $cercle = app(LeCercleService::class);
        $subscriber = User::factory()->create();
        $otherSubscriber = User::factory()->create();
        $cercle->subscribe($subscriber);
        $cercle->subscribe($otherSubscriber);
        User::factory()->create();
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);

        $clubId = $this->actingAs($admin)->postJson('/api/clubs', [
            'name' => 'Cercle Golf', 'city' => 'Rabat', 'address' => 'Club address',
        ])->assertCreated()->json('data.id');

        $notification = Notification::where('announcement_key', 'NEW_CLUB:'.$clubId)->sole();
        $this->assertSame(['clubId' => (string) $clubId], $notification->data);
        Queue::assertPushed(SendLeCercleAnnouncement::class, 2);
        $job = Queue::pushed(SendLeCercleAnnouncement::class, fn ($job) => $job->userId === $subscriber->id)->sole();
        $this->assertTrue($job->afterCommit);
        $job->handle($cercle);
        Mail::assertSent(LeCercleAnnouncement::class, fn ($mail) => $mail->hasTo($subscriber->email));

        $url = URL::signedRoute('le-cercle.unsubscribe', [
            'user' => $subscriber->id, 'version' => $job->subscriptionVersion,
        ]);
        auth()->forgetGuards();
        $this->post($url.'x')->assertForbidden();
        $this->get($url)->assertOk()->assertSee('Confirmer le désabonnement');
        $this->assertNotNull($subscriber->refresh()->le_cercle_subscribed_at);
        $this->post($url)->assertOk()->assertSee('Désabonnement confirmé');
        $this->assertNull($subscriber->refresh()->le_cercle_subscribed_at);
        $this->assertNotNull($otherSubscriber->refresh()->le_cercle_subscribed_at);

        $job->handle($cercle);
        Mail::assertSentCount(1);
    }

    public function test_registration_and_existing_account_enrollment_reuse_authentication(): void
    {
        config(['features.le_cercle' => true]);
        $existing = User::factory()->create(['email' => 'Existing@example.test']);
        $data = [
            'firstName' => 'Alex', 'lastName' => 'Golfer', 'gender' => 'MALE',
            'countryCallingCode' => '+212', 'phoneNumber' => '600000000', 'currentHandicap' => 9,
            'email' => 'New@example.test', 'password' => 'Local-Test-123!', 'leCercle' => true,
        ];

        $this->postJson('/api/le-cercle/subscribe', ['email' => $existing->email])->assertAccepted();
        $this->postJson('/api/auth/sign-up', array_replace($data, ['email' => 'existing@example.test']))
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->postJson('/api/login', ['email' => $existing->email, 'password' => 'invalid', 'leCercle' => true])
            ->assertUnauthorized();
        $this->assertNull($existing->refresh()->le_cercle_subscribed_at);
        $this->postJson('/api/login', ['email' => 'existing@example.test', 'password' => 'password', 'leCercle' => true])
            ->assertOk()->assertJsonPath('data.id', (string) $existing->id);
        $this->assertNotNull($existing->refresh()->le_cercle_subscribed_at);

        $this->postJson('/api/auth/sign-up', $data)->assertCreated();
        $new = User::where('email', 'new@example.test')->sole();
        $this->assertNotNull($new->le_cercle_subscribed_at);
        $this->assertDatabaseCount('users', 2);

        $unsubscribed = User::factory()->create();
        $this->actingAs($existing)->postJson('/api/le-cercle/subscribe', ['email' => $unsubscribed->email])
            ->assertUnprocessable()->assertJsonValidationErrors('email');
        app('auth')->forgetGuards();
        $this->actingAs($unsubscribed)->postJson('/api/le-cercle/subscribe', ['email' => $unsubscribed->email])
            ->assertOk();
        $enrolledAt = $existing->le_cercle_subscribed_at;
        $this->travel(1)->minutes();
        $message = 'Vous êtes déjà inscrit au Cercle avec cette adresse e-mail.';
        $address = ['email' => '  EXISTING@example.test  '];
        $this->actingAs($existing)->postJson('/api/le-cercle/subscribe', $address)
            ->assertConflict()->assertJsonPath('message', $message);
        $this->postJson('/api/auth/logout')->assertOk();
        app('auth')->forgetGuards();
        $this->postJson('/api/le-cercle/subscribe', $address)
            ->assertConflict()->assertJsonPath('message', $message);
        $this->postJson('/api/login', $address + ['password' => 'password', 'leCercle' => true])
            ->assertConflict()->assertJsonPath('message', $message);
        $this->postJson('/api/auth/sign-up', array_replace($data, $address))
            ->assertConflict()->assertJsonPath('message', $message);
        $this->assertDatabaseCount('users', 3);
        $this->assertEquals($enrolledAt, $existing->refresh()->le_cercle_subscribed_at);
    }

    public function test_announcements_join_the_existing_inbox_with_independent_read_states(): void
    {
        config(['features.le_cercle' => true]);
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $first = User::factory()->create();
        $second = User::factory()->create();
        $outsider = User::factory()->create();
        $suspended = User::factory()->create(['status' => User::STATUS_SUSPENDED]);
        $cercle = app(LeCercleService::class);
        foreach ([$first, $second, $suspended] as $user) {
            $cercle->subscribe($user);
        }
        $personal = $first->notifications()->create(['title' => 'Booking', 'message' => 'Confirmed']);

        $this->actingAs($outsider)->postJson('/api/products', ['name' => 'Golf glove'])->assertForbidden();
        $productId = $this->actingAs($admin)->postJson('/api/products', ['name' => 'Golf glove'])->assertCreated()->json('data.id');
        $this->postJson('/api/products', ['name' => 'Hidden product', 'isActive' => false])->assertCreated();
        $productNotification = Notification::where('announcement_key', 'NEW_PRODUCT:'.$productId)->sole();
        $cercle->announce('NEW_PRODUCT', (int) $productId, 'Golf glove');
        $this->assertEqualsCanonicalizing([$first->id, $second->id], $productNotification->recipients()->pluck('users.id')->all());
        $this->assertSame($productNotification->id, $first->sharedNotifications()->sole()->id);
        $this->assertSame($first->id, $first->userNotifications()->sole()->user->id);
        $this->assertSame($productNotification->id, $first->userNotifications()->sole()->notification->id);

        $tournamentId = $this->postJson('/api/tournaments', [
            'name' => 'Cercle Open', 'location' => 'Rabat', 'courseName' => 'Cercle Course', 'entryFee' => 0,
            'date' => now()->addDays(10)->toISOString(), 'maxParticipants' => 10,
            'registrationOpensAt' => now()->addDay()->toISOString(), 'registrationClosesAt' => now()->addDays(5)->toISOString(),
        ])->assertCreated()->json('data.id');
        $this->assertDatabaseMissing('notifications', ['type' => 'NEW_TOURNAMENT']);
        $this->putJson('/api/tournaments', ['id' => $tournamentId, 'status' => Tournament::STATUS_A_VENIR])->assertOk();
        $this->putJson('/api/tournaments', ['id' => $tournamentId, 'description' => 'Updated'])->assertOk();
        $tournamentNotification = Notification::where('type', 'NEW_TOURNAMENT')->sole();
        $this->assertSame(['tournamentId' => (string) $tournamentId], $tournamentNotification->data);
        $this->assertDatabaseCount('notifications', 3);
        $this->assertDatabaseCount('user_notifications', 4);

        $this->actingAs($outsider)->getJson('/api/notifications')->assertOk()->assertJsonCount(0, 'data');
        $this->patchJson("/api/notifications/{$productNotification->id}/read")->assertNotFound();
        $this->actingAs($first)->getJson('/api/notifications')->assertOk()->assertJsonCount(3, 'data')
            ->assertJsonFragment(['productId' => (string) $productId])->assertJsonFragment(['title' => 'Booking']);
        $this->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 3);
        $this->patchJson("/api/notifications/{$productNotification->id}/read")->assertOk()->assertJsonPath('data.isRead', true);
        $this->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 2);
        $this->patchJson('/api/notifications/read-all')->assertOk();
        $this->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 0);
        $this->assertTrue($personal->refresh()->is_read);
        $this->actingAs($second)->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 2);
    }

    public function test_the_database_rejects_duplicate_recipients(): void
    {
        $user = User::factory()->create();
        $notification = Notification::create(['title' => 'Shared', 'message' => 'Announcement']);
        $association = ['user_id' => $user->id, 'notification_id' => $notification->id];
        UserNotification::create($association);

        $this->expectException(QueryException::class);
        UserNotification::create($association);
    }

    public function test_new_account_receives_admin_publications_after_signing_back_in(): void
    {
        config(['features.le_cercle' => true]);
        $email = 'publication@example.test';
        $password = 'Local-Test-123!';
        $this->postJson('/api/auth/sign-up', [
            'firstName' => 'Alex', 'lastName' => 'Golfer', 'gender' => 'MALE',
            'countryCallingCode' => '+212', 'phoneNumber' => '600000000', 'currentHandicap' => 9,
            'email' => $email, 'password' => $password, 'leCercle' => true,
        ])->assertCreated();
        $this->postJson('/api/auth/logout')->assertOk();
        app('auth')->forgetGuards();
        $subscriber = User::where('email', $email)->sole();
        $this->assertNotNull($subscriber->le_cercle_subscribed_at);

        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $product = $this->actingAs($admin)->postJson('/api/products', ['name' => 'Draft glove', 'isActive' => false])
            ->assertCreated()->json('data.id');
        $this->assertDatabaseCount('notifications', 0);
        $this->actingAs($subscriber)->postJson('/api/products/'.$product, ['isActive' => true])->assertForbidden();
        $this->actingAs($admin)->postJson('/api/products/'.$product, ['isActive' => true])->assertOk();
        $this->postJson('/api/products/'.$product, ['name' => 'Edited glove'])->assertOk();
        $this->postJson('/api/products/'.$product, ['isActive' => false])->assertOk();
        $this->postJson('/api/products/'.$product, ['isActive' => true])->assertOk();
        $this->assertDatabaseCount('notifications', 1);

        app('auth')->forgetGuards();
        $token = $this->postJson('/api/login', ['email' => $email, 'password' => $password])
            ->assertOk()->assertJsonPath('data.id', (string) $subscriber->id)->json('token');
        app('auth')->forgetGuards();
        $this->withToken($token);
        $this->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 1);
        $id = $this->getJson('/api/notifications')->assertOk()
            ->assertJsonPath('data.0.data.productId', (string) $product)->json('data.0.id');
        $this->patchJson('/api/notifications/'.$id.'/read')->assertOk()->assertJsonPath('data.isRead', true);
        $this->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 0);

        $this->withoutToken();
        app('auth')->forgetGuards();
        $tournament = $this->actingAs($admin)->postJson('/api/tournaments', [
            'name' => 'Member Open', 'location' => 'Rabat', 'courseName' => 'Cercle Course', 'entryFee' => 0,
            'date' => now()->addDays(10)->toISOString(), 'maxParticipants' => 10,
            'registrationOpensAt' => now()->addDay()->toISOString(), 'registrationClosesAt' => now()->addDays(5)->toISOString(),
        ])->assertCreated()->json('data.id');
        $this->assertDatabaseCount('notifications', 1);
        $this->putJson('/api/tournaments', ['id' => $tournament, 'status' => Tournament::STATUS_A_VENIR])->assertOk();
        $this->actingAs($subscriber)->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 1);
        $this->getJson('/api/notifications')->assertOk()->assertJsonFragment(['tournamentId' => (string) $tournament]);

        $club = Club::create(['name' => 'Club', 'city' => 'Rabat', 'address' => 'Club address']);
        $course = $this->actingAs($admin)->postJson('/api/courses/add', [
            'club_id' => $club->id, 'name' => 'Draft course', 'price_per_player' => 20, 'is_active' => false,
        ])->assertCreated()->json('data.id');
        $this->assertDatabaseCount('notifications', 2);
        $this->patchJson('/api/courses/update', ['id' => $course, 'is_active' => true])->assertOk();
        $this->patchJson('/api/courses/update', ['id' => $course, 'name' => 'Edited course'])->assertOk();
        $this->getJson('/api/golf-courses/'.$course)->assertOk();
        $this->actingAs($subscriber)->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data', 2);
        $this->getJson('/api/notifications')->assertOk()->assertJsonPath('data.0.data.courseId', (string) $course);
        $this->assertDatabaseCount('notifications', 3);
    }

    public function test_only_public_managed_competitions_are_announced_at_publication(): void
    {
        config(['features.le_cercle' => true]);
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $subscriber = User::factory()->create();
        app(LeCercleService::class)->subscribe($subscriber);
        $club = Club::create(['name' => 'Club', 'city' => 'Rabat', 'address' => 'Club address']);
        $course = GolfCourse::create([
            'name' => 'Course', 'club_id' => $club->id, 'location' => 'Rabat',
            'number_of_holes' => 18, 'is_active' => true,
        ]);
        $payload = [
            'name' => 'Le Cercle Cup', 'description' => 'Competition', 'clubId' => $club->id, 'courseId' => $course->id,
            'date' => now()->addDays(5)->format('Y-m-d\T09:00'), 'endsAt' => now()->addDays(5)->format('Y-m-d\T15:00'),
            'opensAt' => now()->addDay()->format('Y-m-d\T09:00'), 'closesAt' => now()->addDays(4)->format('Y-m-d\T18:00'),
            'fee' => 0, 'capacity' => 10, 'format' => 'STABLEFORD', 'conditions' => 'Competition rules',
            'private' => false, 'approval' => false, 'waitlist' => false, 'official' => false,
            'categories' => [['name' => 'Open', 'min' => -10, 'max' => 54]],
        ];
        $public = $this->actingAs($admin)->postJson('/api/admin/competitions', $payload)->assertCreated()->json('data.id');
        $private = $this->postJson('/api/admin/competitions', array_replace($payload, ['private' => true, 'invite' => 'PRIVATE-TEST-123']))
            ->assertCreated()->json('data.id');
        $this->assertDatabaseCount('notifications', 0);
        $this->patchJson("/api/admin/competitions/{$private}/lifecycle", ['action' => 'publish'])->assertOk();
        $this->assertDatabaseCount('notifications', 0);
        $this->patchJson("/api/admin/competitions/{$public}/lifecycle", ['action' => 'publish'])->assertOk();
        $this->assertSame(['tournamentId' => (string) $public], $subscriber->sharedNotifications()->sole()->data);
    }
}
