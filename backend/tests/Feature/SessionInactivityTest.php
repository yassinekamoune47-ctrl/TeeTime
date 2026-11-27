<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\PersonalAccessToken;
use Tests\TestCase;

class SessionInactivityTest extends TestCase
{
    use RefreshDatabase;

    private const ORIGIN = ['Origin' => 'http://localhost'];

    public function test_cookie_expires_at_thirty_minutes_even_with_passive_api_requests(): void
    {
        $user = $this->account();
        $started = now()->startOfSecond();
        $this->travelTo($started);
        $token = $this->openBrowserSession($user);

        $this->travelTo($started->copy()->addMinutes(29));
        $this->forgetGuards();
        $this->withCredentials()->getJson('/api/auth/session', self::ORIGIN)
            ->assertOk()->assertJsonPath('data.expiresAt', $started->copy()->addMinutes(30)->getTimestampMs());

        $this->travelTo($started->copy()->addMinutes(30));
        $this->forgetGuards();
        $this->getJson('/api/auth/me', self::ORIGIN)
            ->assertUnauthorized()->assertJsonPath('code', 'SESSION_EXPIRED');
        $this->assertNull(PersonalAccessToken::findToken($token));
    }

    public function test_explicit_activity_extends_the_cookie_and_an_expired_cookie_cannot_be_revived(): void
    {
        $user = $this->account();
        $started = now()->startOfSecond();
        $this->travelTo($started);
        $this->openBrowserSession($user);

        $this->travelTo($started->copy()->addMinutes(29));
        $this->forgetGuards();
        $this->postJson('/api/auth/session/activity', [], self::ORIGIN)
            ->assertOk()->assertJsonPath('data.expiresAt', $started->copy()->addMinutes(59)->getTimestampMs());

        $this->travelTo($started->copy()->addMinutes(30));
        $this->forgetGuards();
        $this->getJson('/api/auth/me', self::ORIGIN)->assertOk();

        $this->travelTo($started->copy()->addMinutes(59));
        $this->forgetGuards();
        $this->postJson('/api/auth/session/activity', [], self::ORIGIN)->assertUnauthorized();
    }

    public function test_bearer_activity_slides_but_cannot_extend_absolute_expiration(): void
    {
        config(['sanctum.expiration' => 60]);
        $user = $this->account();
        $started = now()->startOfSecond();
        $this->travelTo($started);
        $login = $this->postJson('/api/login', ['email' => $user->email, 'password' => 'original-password'])
            ->assertOk();
        $token = $login->json('token');
        $this->assertSame($started->copy()->addHour()->timestamp, PersonalAccessToken::findToken($token)->expires_at->timestamp);
        $this->forgetGuards();

        foreach ([20, 40, 59] as $minute) {
            $this->travelTo($started->copy()->addMinutes($minute));
            $this->forgetGuards();
            $this->getJson('/api/auth/me', ['Authorization' => 'Bearer '.$token])->assertOk();
        }

        $this->travelTo($started->copy()->addHour());
        $this->forgetGuards();
        $this->getJson('/api/auth/me', ['Authorization' => 'Bearer '.$token])->assertUnauthorized();
    }

    public function test_an_idle_bearer_token_is_revoked_even_before_its_absolute_expiration(): void
    {
        $user = $this->account();
        $token = $user->createToken('test', ['*'], now()->addDay())->plainTextToken;

        $this->travel(30)->minutes();
        $this->getJson('/api/auth/me', ['Authorization' => 'Bearer '.$token])
            ->assertUnauthorized()->assertJsonPath('code', 'SESSION_EXPIRED');
        $this->assertNull(PersonalAccessToken::findToken($token));
    }

    public function test_only_an_admin_can_change_the_idle_default_and_it_applies_to_existing_sessions(): void
    {
        config(['session_policy.idle_minutes' => 25]);
        $user = $this->account();
        $admin = $this->account(User::ROLE_ADMIN);
        $started = now()->startOfSecond();
        $this->travelTo($started);
        $this->openBrowserSession($user);
        $this->forgetGuards();

        $this->putJson('/api/admin/settings/session', ['idleMinutes' => 10], self::ORIGIN)->assertForbidden();
        $this->forgetGuards();
        $headers = ['Authorization' => 'Bearer '.$admin->createToken('settings')->plainTextToken];
        $this->getJson('/api/admin/settings/session', $headers)->assertOk()->assertJsonPath('data.idleMinutes', 25);
        $this->forgetGuards();
        $this->putJson('/api/admin/settings/session', ['idleMinutes' => 0], $headers)->assertUnprocessable();
        $this->forgetGuards();
        $this->putJson('/api/admin/settings/session', ['idleMinutes' => 10], $headers)
            ->assertOk()->assertJsonPath('data.idleMinutes', 10)->assertJsonPath('data.defaultMinutes', 25);
        $this->assertDatabaseHas('application_settings', ['key' => 'session_idle_minutes', 'value' => 10]);

        $this->travelTo($started->copy()->addMinutes(10));
        $this->forgetGuards();
        $this->getJson('/api/auth/me', self::ORIGIN)->assertUnauthorized();
    }

    private function account(string $role = User::ROLE_PLAYER): User
    {
        return User::factory()->create(['role' => $role, 'status' => 'ACTIVE', 'password' => 'original-password']);
    }

    private function openBrowserSession(User $user): string
    {
        config(['session.driver' => 'database']);
        $name = config('session.cookie');
        $response = $this->postJson('/api/login', ['email' => $user->email, 'password' => 'original-password'], self::ORIGIN)
            ->assertOk();
        $this->withCredentials()->withUnencryptedCookie($name, $response->getCookie($name, false)->getValue());

        return $response->json('token');
    }

    private function forgetGuards(): void
    {
        app('auth')->forgetGuards();
        // The test kernel reuses the container between HTTP requests.
        app('session.store')->flush();
    }
}
