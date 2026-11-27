<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AuditAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_audit_requires_an_active_admin_and_excludes_event_metadata(): void
    {
        $url = '/api/admin/audit';
        $this->getJson($url)->assertUnauthorized();

        foreach (['PLAYER', 'MANAGER'] as $role) {
            $this->actingAs(User::factory()->create(['role' => $role]))
                ->getJson($url)->assertForbidden();
        }

        $admin = User::factory()->create(['role' => 'ADMIN']);
        $this->actingAs($admin)->getJson($url)->assertOk()->assertJsonCount(0, 'data');
        AuditEvent::record($admin, 'user.reactivate', $admin, ['internal' => 'value']);
        AuditEvent::record($admin, 'user.suspend', $admin);

        $this->getJson($url)->assertOk()
            ->assertJsonPath('data.0.action', 'user.suspend')
            ->assertJsonPath('data.1.action', 'user.reactivate')
            ->assertJsonMissingPath('data.1.metadata');
        $this->getJson($url.'?page=0')->assertUnprocessable();
    }
}
