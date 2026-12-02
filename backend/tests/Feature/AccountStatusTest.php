<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AccountStatusTest extends TestCase
{
    use RefreshDatabase;

    public function test_suspension_blocks_login_and_existing_credentials_until_reactivation_and_is_audited(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN']);
        $player = User::factory()->create();
        $origin = ['Origin' => 'http://localhost'];
        $credentials = ['email' => $player->email, 'password' => 'password'];
        $login = $this->postJson('/api/login', $credentials, $origin)->assertOk();
        $bearer = ['Authorization' => 'Bearer '.$login->json('token')];
        $cookieName = config('session.cookie');
        $cookie = $login->getCookie($cookieName, false)->getValue();
        app('auth')->forgetGuards();

        $path = '/api/users/change-status';
        $payload = ['userId' => (string) $player->id, 'status' => 'SUSPENDED'];
        $this->actingAs($admin)->patchJson($path, $payload)
            ->assertOk()->assertJsonPath('data.status', 'SUSPENDED');
        $this->patchJson($path, $payload)->assertOk();
        $this->assertDatabaseCount('audit_events', 1);
        app('auth')->forgetGuards();

        $this->postJson('/api/login', $credentials)->assertForbidden();
        $this->getJson('/api/dashboard/player', $bearer)->assertForbidden()
            ->assertJsonPath('code', 'ACCOUNT_SUSPENDED');
        app('auth')->forgetGuards();
        $this->postJson('/api/mfa/activate', [], $bearer)->assertForbidden();
        app('auth')->forgetGuards();
        $this->withCredentials()->withUnencryptedCookie($cookieName, $cookie)
            ->getJson('/api/auth/me', $origin)->assertForbidden();
        app('auth')->forgetGuards();
        $this->getJson('/api/clubs', $origin)->assertOk();
        app('auth')->forgetGuards();

        $this->actingAs($admin)->patchJson($path, array_replace($payload, ['status' => 'ACTIVE']))
            ->assertOk()->assertJsonPath('data.status', 'ACTIVE');
        $events = AuditEvent::query()->orderBy('id')->get();
        $this->assertSame(['user.suspend', 'user.reactivate'], $events->pluck('action')->all());
        foreach ($events as $event) {
            $this->assertEquals($admin->id, $event->actor_id);
            $this->assertSame('users', $event->subject_type);
            $this->assertEquals($player->id, $event->subject_id);
            $this->assertNotNull($event->created_at);
        }
        app('auth')->forgetGuards();
        $this->getJson('/api/auth/me', $origin)->assertOk();
        app('auth')->forgetGuards();
        $this->postJson('/api/login', $credentials)->assertOk();
    }

    public function test_status_validation_and_administrator_protection(): void
    {
        $admin = User::factory()->create(['role' => 'ADMIN']);
        $player = User::factory()->create();
        $apex = User::factory()->create(['role' => 'ADMIN_APEX']);
        $path = '/api/users/change-status';

        $this->actingAs($player)->patchJson($path, [
            'userId' => $admin->id, 'status' => 'SUSPENDED',
        ])->assertForbidden();
        $this->actingAs($admin);
        foreach (['PENDING', 'active', null, ['ACTIVE']] as $invalid) {
            $this->patchJson($path, ['userId' => $player->id, 'status' => $invalid])
                ->assertUnprocessable()->assertJsonValidationErrors('status');
        }
        $this->patchJson($path, ['userId' => $admin->id, 'status' => 'SUSPENDED'])
            ->assertConflict()->assertJsonPath('message', 'Vous ne pouvez pas suspendre votre propre compte.');
        $this->assertDatabaseCount('audit_events', 0);
        $this->actingAs($apex)->patchJson($path, ['userId' => $admin->id, 'status' => 'SUSPENDED'])
            ->assertOk()->assertJsonPath('data.status', 'SUSPENDED');
        $this->assertTrue($apex->fresh()->isActive());
        $this->actingAs($admin->fresh())->patchJson($path, ['userId' => $apex->id, 'status' => 'SUSPENDED'])
            ->assertForbidden();
    }

    public function test_database_rejects_an_invalid_status(): void
    {
        $player = User::factory()->create();

        $this->expectException(QueryException::class);
        DB::table('users')->where('id', $player->id)->update(['status' => 'PENDING']);
    }
}
