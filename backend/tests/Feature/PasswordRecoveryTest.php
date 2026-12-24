<?php

namespace Tests\Feature;

use App\Mail\PasswordRecoveryCode;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class PasswordRecoveryTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = ['Origin' => 'http://localhost'];
    private const OLD_PASSWORD = 'original-password';
    private const NEW_PASSWORD = 'new-private-password';

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
    }

    public function test_request_has_the_same_public_response_for_known_and_unknown_emails(): void
    {
        config(['queue.default' => 'database']);
        $user = User::factory()->create();
        $expected = $this->postJson('/api/auth/password/request', ['email' => $user->email])
            ->assertAccepted()->assertJsonPath('data', null)->json();
        $this->postJson('/api/auth/password/request', ['email' => 'unknown@example.test'])
            ->assertAccepted()->assertExactJson($expected);

        $code = $this->sentCode($user);
        Mail::assertSentCount(1);
        $this->assertMatchesRegularExpression('/^\d{6}$/', $code);
        $this->assertNotSame($code, DB::table('password_reset_tokens')->where('email', $user->email)->value('token'));
        $this->assertDatabaseMissing('password_reset_tokens', ['email' => 'unknown@example.test']);
    }

    public function test_player_recovers_the_account_and_all_existing_credentials_are_revoked(): void
    {
        config(['session.driver' => 'database']);
        $user = User::factory()->create(['password' => self::OLD_PASSWORD, 'role' => User::ROLE_PLAYER, 'status' => 'ACTIVE']);
        $other = User::factory()->create();
        $otherToken = $other->createToken('other');
        $cookieName = config('session.cookie');
        $login = $this->postJson('/api/login', ['email' => $user->email, 'password' => self::OLD_PASSWORD], self::ORIGIN)
            ->assertOk();
        $previousCookie = $login->getCookie($cookieName, false)->getValue();
        $previousToken = $login->json('token');
        $otherDeviceToken = $user->createToken('second-device')->plainTextToken;
        $this->assertDatabaseHas('sessions', ['user_id' => $user->id]);
        DB::table('sessions')->insert([
            'id' => 'second-device-session', 'user_id' => $user->id, 'payload' => '', 'last_activity' => now()->timestamp,
        ]);
        DB::table('sessions')->insert([
            'id' => 'other-account-session', 'user_id' => $other->id, 'payload' => '', 'last_activity' => now()->timestamp,
        ]);

        app('auth')->forgetGuards();
        $this->withCredentials()->withUnencryptedCookie($cookieName, $previousCookie)
            ->getJson('/api/auth/me', self::ORIGIN)->assertOk();

        $code = $this->requestCode($user);
        $grant = $this->verify($user, $code)->assertOk()->json('data.token');
        $this->verify($user, $code)->assertUnprocessable();
        app('auth')->forgetGuards();
        $this->resetPassword($user, $grant)->assertOk();
        $this->resetPassword($user, $grant)->assertUnprocessable();
        $this->verify($user, $code)->assertUnprocessable();

        $this->assertTrue(Hash::check(self::NEW_PASSWORD, $user->fresh()->password));
        $this->assertNotSame($user->remember_token, $user->fresh()->remember_token);
        $this->assertDatabaseMissing('sessions', ['user_id' => $user->id]);
        $this->assertDatabaseHas('sessions', ['id' => 'other-account-session']);
        $this->assertDatabaseMissing('personal_access_tokens', ['tokenable_id' => $user->id]);
        $this->assertModelExists($otherToken->accessToken);

        app('auth')->forgetGuards();
        $this->getJson('/api/auth/me', self::ORIGIN)->assertUnauthorized();
        foreach ([$previousToken, $otherDeviceToken] as $token) {
            app('auth')->forgetGuards();
            $this->getJson('/api/auth/me', ['Authorization' => 'Bearer '.$token])->assertUnauthorized();
        }

        app('auth')->forgetGuards();
        $this->postJson('/api/login', ['email' => $user->email, 'password' => self::OLD_PASSWORD])->assertUnauthorized();
        $freshLogin = $this->postJson('/api/login', ['email' => $user->email, 'password' => self::NEW_PASSWORD], self::ORIGIN)
            ->assertOk();
        app('auth')->forgetGuards();
        $this->withUnencryptedCookie($cookieName, $freshLogin->getCookie($cookieName, false)->getValue())
            ->getJson('/api/auth/me', self::ORIGIN)->assertOk()->assertJsonPath('data.id', (string) $user->id);
    }

    public function test_incorrect_code_is_rejected_and_the_fifth_failure_locks_the_challenge(): void
    {
        $user = User::factory()->create();
        $code = $this->requestCode($user);
        $incorrect = $code === '000000' ? '000001' : '000000';
        $unknown = new User(['email' => 'unknown@example.test']);
        $expected = $this->verify($unknown, $incorrect)->assertUnprocessable()->json();

        for ($attempt = 1; $attempt <= 5; $attempt++) {
            $this->verify($user, $incorrect)->assertUnprocessable()->assertExactJson($expected);
            $this->assertDatabaseHas('password_reset_tokens', ['email' => $user->email, 'attempts' => $attempt]);
        }

        $this->verify($user, $code)->assertUnprocessable()->assertExactJson($expected);
    }

    public function test_code_and_verified_grant_expire_at_the_five_minute_deadline(): void
    {
        $user = User::factory()->create();
        $another = User::factory()->create();
        $code = $this->requestCode($user);
        $anotherCode = $this->requestCode($another);

        $this->travel(4)->minutes();
        $grant = $this->verify($another, $anotherCode)->assertOk()->json('data.token');
        $this->travel(1)->minutes();
        $this->verify($user, $code)->assertUnprocessable();
        $this->resetPassword($another, $grant)->assertUnprocessable();
    }

    public function test_resending_a_code_invalidates_the_previous_code(): void
    {
        $user = User::factory()->create();
        $oldCode = $this->requestCode($user);

        $this->travel(1)->minutes();
        $newCode = $this->requestCode($user);

        $this->assertNotSame($oldCode, $newCode);
        $this->verify($user, $oldCode)->assertUnprocessable();
        $this->verify($user, $newCode)->assertOk();
    }

    public function test_request_throttling_has_the_same_rules_for_unknown_addresses_and_email_case(): void
    {
        $user = User::factory()->create();
        $this->requestCode($user);
        $this->postJson('/api/auth/password/request', ['email' => strtoupper($user->email)])
            ->assertTooManyRequests()->assertHeader('Retry-After');
        $this->postJson('/api/auth/password/request', ['email' => 'unknown@example.test'])->assertAccepted();
        $this->postJson('/api/auth/password/request', ['email' => 'unknown@example.test'])->assertTooManyRequests();
        Mail::assertSentCount(1);
    }

    public function test_new_code_replaces_the_previous_grant_and_grants_are_account_bound(): void
    {
        $user = User::factory()->create();
        $another = User::factory()->create();
        $code = $this->requestCode($user);
        $anotherCode = $this->requestCode($another);
        $grant = $this->verify($user, $code)->assertOk()->json('data.token');
        $this->verify($another, $anotherCode)->assertOk();
        $this->resetPassword($another, $grant)->assertUnprocessable();

        $this->travel(1)->minutes();
        $newCode = $this->requestCode($user);
        $this->resetPassword($user, $grant)->assertUnprocessable();
        $newGrant = $this->verify($user, $newCode)->assertOk()->json('data.token');
        $this->resetPassword($user, $newGrant)->assertOk();
    }

    public function test_a_logging_transport_is_rejected_before_generating_a_code(): void
    {
        $user = User::factory()->create();
        config(['mail.password_recovery_mailer' => 'failover']);
        $this->expectException(\LogicException::class);

        try {
            (new \App\Jobs\SendPasswordRecoveryCode($user->email, 'fr'))->handle(app(\App\Services\PasswordRecovery::class));
        } finally {
            $this->assertDatabaseMissing('password_reset_tokens', ['email' => $user->email]);
            Mail::assertNothingSent();
        }
    }

    private function requestCode(User $user): string
    {
        $this->postJson('/api/auth/password/request', ['email' => $user->email])->assertAccepted();

        return $this->sentCode($user);
    }

    private function sentCode(User $user): string
    {
        return Mail::sent(PasswordRecoveryCode::class, fn (PasswordRecoveryCode $mail) => $mail->hasTo($user->email))
            ->last()->content()->with['code'];
    }

    private function verify(User $user, string $code): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/auth/password/verify', ['email' => $user->email, 'code' => $code]);
    }

    private function resetPassword(User $user, string $grant): \Illuminate\Testing\TestResponse
    {
        return $this->postJson('/api/auth/password/reset', [
            'email' => $user->email,
            'token' => $grant,
            'password' => self::NEW_PASSWORD,
            'password_confirmation' => self::NEW_PASSWORD,
        ]);
    }
}
