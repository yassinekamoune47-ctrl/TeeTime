<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\Membership;
use App\Models\MembershipRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ClubMemberManagementTest extends TestCase
{
    use RefreshDatabase;

    /** 1x1 PNG built from bytes, so tests do not depend on the GD extension. */
    private function png(string $name): UploadedFile
    {
        return UploadedFile::fake()->createWithContent($name, base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
    }

    private function manager(): array
    {
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER]);
        $club = Club::create(['name' => 'Test Club', 'city' => 'Rabat', 'address' => 'Rabat', 'owner_id' => $manager->id, 'status' => 'ACTIVE']);
        return [$manager, $club];
    }

    public function test_manager_can_create_update_view_search_filter_and_paginate_club_members(): void
    {
        [$manager, $club] = $this->manager();
        $payload = ['lastName' => 'El Amrani', 'firstName' => 'Sara', 'gender' => 'FEMALE', 'phone' => '0612345678', 'email' => 'sara@example.com', 'address' => 'Rabat', 'status' => 'ACTIF'];

        $created = $this->actingAs($manager)->postJson('/api/club-members', $payload)->assertCreated()->assertJsonPath('data.fullName', 'Sara El Amrani');
        $id = $created->json('data.id');
        $this->assertDatabaseHas('club_members', ['id' => $id, 'club_id' => $club->id, 'address' => 'Rabat', 'gender' => 'FEMALE', 'phone' => '0612345678']);

        $plan = Membership::create(['club_id' => $club->id, 'title' => 'Cotisation annuelle', 'price' => 1200, 'status' => 'ACTIVE']);
        ClubMember::findOrFail($id)->update(['membership_id' => $plan->id]);

        $this->getJson('/api/club-members?search=sara')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->getJson('/api/club-members?membershipId='.$plan->id)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.membershipType', 'Cotisation annuelle');
        $this->getJson('/api/club-members?status=ACTIF')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/club-members?status=EXPIRE')->assertOk()->assertJsonCount(0, 'data');
        for ($i = 0; $i < 10; $i++) ClubMember::create(['club_id' => $club->id, 'last_name' => 'Other '.$i, 'first_name' => 'Player', 'status' => 'ACTIF']);
        $this->getJson('/api/club-members?perPage=10&page=1')->assertOk()->assertJsonCount(10, 'data')->assertJsonPath('pagination.total', 11)->assertJsonPath('pagination.lastPage', 2);
        $this->getJson('/api/club-members?perPage=10&page=2')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('pagination.currentPage', 2);
        $this->getJson("/api/club-members/{$id}")->assertOk()->assertJsonPath('data.email', 'sara@example.com');
        $this->putJson("/api/club-members/{$id}", [...$payload, 'status' => 'SUSPENDU'])->assertOk()->assertJsonPath('data.status', 'SUSPENDU');
    }

    public function test_required_fields_and_status_are_validated(): void
    {
        [$manager] = $this->manager();
        $this->actingAs($manager)->postJson('/api/club-members', [])->assertUnprocessable()->assertJsonValidationErrors(['lastName', 'firstName', 'gender', 'phone', 'status']);
        $this->postJson('/api/club-members', ['lastName' => 'Doe', 'firstName' => 'Jane', 'status' => 'UNKNOWN'])->assertUnprocessable()->assertJsonValidationErrors('status');
        $base = ['lastName' => 'Doe', 'firstName' => 'Jane', 'gender' => 'MALE', 'status' => 'ACTIF'];
        $this->postJson('/api/club-members', [...$base, 'phone' => '123456789'])->assertUnprocessable()->assertJsonValidationErrors('phone');
        $this->postJson('/api/club-members', [...$base, 'phone' => '12345678901'])->assertUnprocessable()->assertJsonValidationErrors('phone');
        $this->postJson('/api/club-members', [...$base, 'phone' => '0612345678', 'email' => 'not-an-email'])->assertUnprocessable()->assertJsonValidationErrors('email');
    }

    public function test_manager_can_create_member_with_optional_blank_birth_date_and_valid_phone(): void
    {
        [$manager, $club] = $this->manager();
        $response = $this->actingAs($manager)->postJson('/api/club-members', [
            'lastName' => 'Benali', 'firstName' => 'Nora', 'gender' => 'FEMALE',
            'phone' => '0612345678', 'email' => '', 'address' => '',
            'birthDate' => '', 'cinNumber' => '', 'emergencyContactName' => '',
            'emergencyContactPhone' => '', 'status' => 'ACTIF', 'membershipId' => null,
        ])->assertCreated()->assertJsonPath('success', true)->assertJsonPath('data.birthDate', null);

        $this->assertDatabaseHas('club_members', [
            'id' => $response->json('data.id'), 'club_id' => $club->id,
            'phone' => '0612345678', 'birth_date' => null,
        ]);
    }

    public function test_member_data_is_not_exposed_to_players_or_another_club(): void
    {
        [$manager, $club] = $this->manager();
        $member = ClubMember::create(['club_id' => $club->id, 'last_name' => 'Secret', 'first_name' => 'Golfer', 'email' => 'private@example.com', 'status' => 'ACTIF']);
        $this->getJson('/api/club-members')->assertUnauthorized();
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))->getJson('/api/club-members')->assertForbidden();
        [$otherManager, $otherClub] = $this->manager();
        ClubMember::create(['club_id' => $otherClub->id, 'last_name' => 'Local', 'first_name' => 'Member', 'status' => 'ACTIF']);
        $otherResponse = $this->actingAs($otherManager)->getJson('/api/club-members')->assertOk()->assertJsonCount(1, 'data');
        $this->assertStringNotContainsString('private@example.com', $otherResponse->getContent());
        $this->getJson('/api/club-members?clubId='.$club->id)->assertUnprocessable();
        $this->actingAs($otherManager)->getJson("/api/club-members/{$member->id}")->assertNotFound();
    }

    public function test_club_and_user_relations_and_member_status_are_independent(): void
    {
        [$manager, $club] = $this->manager();
        $user = User::factory()->create(['role' => User::ROLE_PLAYER, 'status' => User::STATUS_SUSPENDED, 'email' => 'linked@example.com']);
        $this->actingAs($manager)->postJson('/api/club-members', [
            'lastName' => 'Golfer', 'firstName' => 'Linked', 'gender' => 'MALE', 'phone' => '0612345678', 'email' => $user->email, 'status' => 'ACTIF',
        ])->assertCreated()->assertJsonPath('data.status', 'ACTIF');

        $member = ClubMember::where('email', $user->email)->firstOrFail();
        $this->assertSame($club->id, $member->club->id);
        $this->assertSame($user->id, $member->user->id);
        $this->assertTrue($club->clubMembers()->whereKey($member->id)->exists());
        $this->assertTrue($user->clubMembers()->whereKey($member->id)->exists());
        $this->assertSame(User::STATUS_SUSPENDED, $user->fresh()->status);
        $this->assertSame('ACTIF', $member->fresh()->status);
    }

    public function test_admin_club_lists_keep_id_for_relations_and_return_club_name_for_display(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        \Illuminate\Support\Facades\DB::table('clubs')->insert([
            'id' => 4, 'name' => 'Royal Golf de Rabat', 'city' => 'Rabat', 'address' => 'Rabat', 'status' => 'ACTIVE',
        ]);
        $club = Club::findOrFail(4);
        ClubMember::create(['club_id' => $club->id, 'last_name' => 'Test', 'first_name' => 'Golfer', 'status' => 'ACTIF']);

        $response = $this->actingAs($admin)->getJson('/api/club-members')->assertOk();
        $response->assertJsonFragment(['id' => '4', 'name' => 'Royal Golf de Rabat'])
            ->assertJsonFragment(['clubId' => '4', 'clubName' => 'Royal Golf de Rabat']);
    }

    public function test_detail_history_is_limited_to_the_member_club(): void
    {
        [$manager, $club] = $this->manager();
        [, $otherClub] = $this->manager();
        $user = User::factory()->create(['role' => User::ROLE_PLAYER, 'email' => 'history@example.com']);
        $ownPlan = Membership::create(['club_id' => $club->id, 'title' => 'Plan du club', 'price' => 100, 'status' => 'ACTIVE']);
        $otherPlan = Membership::create(['club_id' => $otherClub->id, 'title' => 'Plan autre club', 'price' => 100, 'status' => 'ACTIVE']);
        foreach ([$ownPlan, $otherPlan] as $plan) MembershipRequest::create(['user_id' => $user->id, 'membership_id' => $plan->id, 'status' => 'ACCEPTED']);
        $member = ClubMember::create(['club_id' => $club->id, 'user_id' => $user->id, 'last_name' => 'History', 'first_name' => 'Member', 'email' => $user->email, 'status' => 'ACTIF']);

        $this->actingAs($manager)->getJson("/api/club-members/{$member->id}")
            ->assertOk()->assertJsonCount(1, 'data.history')->assertJsonPath('data.history.0.planName', 'Plan du club');
        $this->getJson('/api/club-members')->assertOk()->assertJsonPath('data.0.history', []);
    }

    public function test_admin_can_manage_and_filter_members_across_clubs(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        [, $firstClub] = $this->manager();
        [, $secondClub] = $this->manager();
        $firstPlan = Membership::create(['club_id' => $firstClub->id, 'title' => 'Plan Nord', 'price' => 100, 'duration_months' => 24, 'status' => 'ACTIVE']);
        $secondPlan = Membership::create(['club_id' => $secondClub->id, 'title' => 'Plan Sud', 'price' => 200, 'duration_months' => 12, 'status' => 'ACTIVE']);
        ClubMember::create(['club_id' => $firstClub->id, 'membership_id' => $firstPlan->id, 'last_name' => 'Alpha', 'first_name' => 'Club', 'status' => 'ACTIF']);
        ClubMember::create(['club_id' => $secondClub->id, 'membership_id' => $secondPlan->id, 'last_name' => 'Beta', 'first_name' => 'Club', 'status' => 'EXPIRE']);

        $all = $this->actingAs($admin)->getJson('/api/club-members')->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('data.0.clubName', $firstClub->name)
            ->assertJsonPath('pagination.total', 2)->assertJsonPath('summary.total', 2);
        $this->assertTrue($all->json('success'));
        $this->getJson('/api/club-members?clubId='.$firstClub->id)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.clubId', (string) $firstClub->id)->assertJsonPath('summary.total', 1);
        $this->getJson('/api/club-members?clubId='.$secondClub->id)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.fullName', 'Club Beta')->assertJsonPath('summary.total', 1);
        $this->getJson('/api/club-members?status=ACTIF')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.clubId', (string) $firstClub->id);
        $this->getJson('/api/club-members?membershipId='.$secondPlan->id)->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.clubId', (string) $secondClub->id);
        $this->getJson('/api/club-members?search=Beta&status=EXPIRE&membershipId='.$secondPlan->id)
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.clubId', (string) $secondClub->id);

        $created = $this->postJson('/api/club-members', [
            'clubId' => $firstClub->id, 'lastName' => 'New', 'firstName' => 'Member', 'gender' => 'FEMALE', 'phone' => '0612345678', 'email' => 'admin-member@example.com',
            'status' => 'ACTIF', 'membershipId' => $firstPlan->id,
        ])->assertCreated()->assertJsonPath('data.clubName', $firstClub->name);
        $id = $created->json('data.id');
        $this->assertDatabaseHas('club_members', [
            'id' => $id, 'membership_id' => $firstPlan->id,
            'membership_price_snapshot' => 100, 'membership_duration_months_snapshot' => 24,
        ]);
        $this->assertSame(24, $created->json('data.membershipDurationMonths'));
        $this->assertEquals(100, $created->json('data.membershipPrice'));
        $firstPlan->update(['price' => 999]);
        $this->getJson("/api/club-members/{$id}")->assertOk()->assertJsonPath('data.membershipPrice', 100);

        $this->putJson("/api/club-members/{$id}", [
            'clubId' => $secondClub->id, 'lastName' => 'Updated', 'firstName' => 'Member', 'gender' => 'FEMALE', 'phone' => '0612345678', 'email' => 'admin-member@example.com',
            'status' => 'SUSPENDU', 'membershipId' => $secondPlan->id,
        ])->assertOk()->assertJsonPath('data.clubName', $secondClub->name)->assertJsonPath('data.status', 'SUSPENDU');
        $this->assertDatabaseHas('club_members', [
            'id' => $id, 'membership_id' => $secondPlan->id,
            'membership_price_snapshot' => 200, 'membership_duration_months_snapshot' => 12,
        ]);
        $this->getJson("/api/club-members/{$id}")->assertOk()->assertJsonPath('data.clubId', (string) $secondClub->id);
    }

    public function test_creation_trace_is_set_by_server_and_kept_after_updates_with_club_scope(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN, 'name' => 'Admin Créateur']);
        [$managerA, $clubA] = $this->manager();
        [$managerB] = $this->manager();
        $plan = Membership::create(['club_id' => $clubA->id, 'title' => 'Formule A', 'price' => 100, 'duration_months' => 12, 'status' => 'ACTIVE']);

        $created = $this->actingAs($admin)->postJson('/api/club-members', [
            'clubId' => $clubA->id, 'lastName' => 'Traçable', 'firstName' => 'Adhérent', 'gender' => 'MALE',
            'phone' => '0612345678', 'status' => 'ACTIF', 'membershipId' => $plan->id,
            'created_by' => $managerB->id, 'creation_source' => 'MANAGER',
        ])->assertCreated()->assertJsonPath('data.creationSource', 'ADMIN')->assertJsonPath('data.createdBy', 'Admin Créateur');
        $id = $created->json('data.id');
        $createdAt = $created->json('data.createdAt');
        $this->assertDatabaseHas('club_members', ['id' => $id, 'club_id' => $clubA->id, 'created_by' => $admin->id, 'creation_source' => 'ADMIN']);

        $this->actingAs($managerA)->getJson('/api/club-members')->assertOk()->assertJsonPath('data.0.id', $id);
        $this->assertSame('ADMIN', $created->json('data.creationSource'));
        $this->actingAs($managerB)->getJson('/api/club-members')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($managerA)->getJson("/api/club-members/{$id}")->assertOk()
            ->assertJsonPath('data.creationSource', 'ADMIN')->assertJsonPath('data.createdBy', 'Admin Créateur')
            ->assertJsonPath('data.createdAt', $createdAt);
        $this->putJson("/api/club-members/{$id}", [
            'lastName' => 'Traçable', 'firstName' => 'Modifié', 'gender' => 'MALE', 'phone' => '0612345678', 'status' => 'ACTIF',
            'created_by' => $managerB->id, 'creation_source' => 'MANAGER',
        ])->assertOk()->assertJsonPath('data.createdById', (string) $admin->id)->assertJsonPath('data.creationSource', 'ADMIN');

        $managerMember = $this->postJson('/api/club-members', [
            'lastName' => 'Local', 'firstName' => 'Membre', 'gender' => 'FEMALE', 'phone' => '0698765432', 'status' => 'ACTIF',
        ])->assertCreated()->assertJsonPath('data.creationSource', 'MANAGER')->assertJsonPath('data.createdById', (string) $managerA->id);
        $this->assertSame('MANAGER', $managerMember->json('data.creationSource'));
    }

    public function test_member_deletion_is_club_scoped_soft_and_preserves_subscription_history(): void
    {
        [$managerA, $clubA] = $this->manager();
        [$managerB, $clubB] = $this->manager();
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        $memberA = ClubMember::create([
            'club_id' => $clubA->id, 'created_by' => $managerA->id, 'creation_source' => 'MANAGER',
            'last_name' => 'À conserver', 'first_name' => 'Abonné', 'status' => 'ACTIF',
        ]);
        $subscription = ClubSubscription::create([
            'club_member_id' => $memberA->id, 'club_id' => $clubA->id, 'periodicity' => 'YEARLY',
            'total_price' => 1200, 'start_date' => today(), 'end_date' => today()->addYear(), 'schedule_version' => 1,
        ]);

        $this->actingAs($managerB)->deleteJson('/api/club-members/'.$memberA->id)->assertNotFound();
        $this->assertDatabaseHas('club_members', ['id' => $memberA->id, 'deleted_at' => null]);

        $this->actingAs($managerA)->deleteJson('/api/club-members/'.$memberA->id)->assertOk();
        $this->assertSoftDeleted('club_members', ['id' => $memberA->id]);
        $this->assertDatabaseHas('club_subscriptions', ['id' => $subscription->id, 'club_member_id' => $memberA->id]);
        $retainedMember = $subscription->fresh()->member;
        $this->assertSame('Abonné À conserver', trim($retainedMember->first_name.' '.$retainedMember->last_name));
        $this->getJson('/api/club-members')->assertOk()->assertJsonCount(0, 'data')->assertJsonPath('summary.total', 0);

        $memberB = ClubMember::create(['club_id' => $clubB->id, 'last_name' => 'Admin', 'first_name' => 'Cible', 'status' => 'ACTIF']);
        $this->actingAs($admin)->deleteJson('/api/club-members/'.$memberB->id)->assertOk();
        $this->assertSoftDeleted('club_members', ['id' => $memberB->id]);
    }

    public function test_admin_must_choose_an_active_catalog_formula_when_adding_a_member(): void
    {
        $admin = User::factory()->create(['role' => User::ROLE_ADMIN]);
        [, $club] = $this->manager();
        $active = Membership::create(['club_id' => $club->id, 'title' => 'Formule active', 'price' => 350, 'duration_months' => 24, 'status' => 'ACTIVE']);
        $legacy = Membership::create(['club_id' => $club->id, 'title' => 'Ancienne formule', 'price' => 175, 'duration_months' => 6, 'status' => 'ACTIVE']);
        $inactive = Membership::create(['club_id' => $club->id, 'title' => 'Formule désactivée', 'price' => 200, 'duration_months' => 12, 'status' => 'SUSPENDED']);
        $payload = ['clubId' => $club->id, 'lastName' => 'Test', 'firstName' => 'Membre', 'gender' => 'FEMALE', 'phone' => '0612345678', 'status' => 'ACTIF'];

        $this->actingAs($admin)->postJson('/api/club-members', $payload)
            ->assertUnprocessable()->assertJsonValidationErrors('membershipId');
        $this->postJson('/api/club-members', [...$payload, 'membershipId' => $inactive->id])
            ->assertUnprocessable()->assertJsonValidationErrors('membershipId');
        $this->postJson('/api/club-members', [...$payload, 'membershipId' => $active->id])
            ->assertCreated()->assertJsonPath('data.membershipDurationMonths', 24)->assertJsonPath('data.membershipPrice', 350);
        $this->postJson('/api/club-members', [...$payload, 'membershipId' => $legacy->id])
            ->assertUnprocessable()->assertJsonValidationErrors('membershipId');
        $this->getJson('/api/club-members')->assertOk()->assertJsonCount(1, 'membershipTypes')
            ->assertJsonPath('membershipTypes.0.durationMonths', 24);
    }

    public function test_identity_and_emergency_contact_fields_are_validated_and_kept_on_partial_updates(): void
    {
        [$manager, $club] = $this->manager();
        $base = ['lastName' => 'Bennani', 'firstName' => 'Omar', 'gender' => 'MALE', 'phone' => '0612345678', 'status' => 'ACTIF'];
        $payload = [...$base, 'cinNumber' => ' be 123456 ', 'birthDate' => '1990-05-14', 'emergencyContactName' => 'Leila Bennani', 'emergencyContactPhone' => '0698765432'];

        $id = $this->actingAs($manager)->postJson('/api/club-members', $payload)->assertCreated()
            ->assertJsonPath('data.cinNumber', 'BE123456')
            ->assertJsonPath('data.birthDate', '1990-05-14')
            ->assertJsonPath('data.emergencyContactName', 'Leila Bennani')
            ->assertJsonPath('data.emergencyContactPhone', '0698765432')
            ->assertJsonPath('data.cinFront', null)
            ->json('data.id');

        $this->getJson('/api/club-members?search=be1234')->assertOk()->assertJsonPath('data.0.id', $id);
        // Same CIN in the same club is rejected; another club may hold it.
        $this->postJson('/api/club-members', [...$base, 'firstName' => 'Autre', 'cinNumber' => 'BE123456'])->assertUnprocessable()->assertJsonValidationErrors('cinNumber');
        [$otherManager] = $this->manager();
        $this->actingAs($otherManager)->postJson('/api/club-members', [...$base, 'cinNumber' => 'BE123456'])->assertCreated();

        $this->actingAs($manager);
        foreach ([['cinNumber' => '123456'], ['cinNumber' => 'ABC12345'], ['birthDate' => now()->addDay()->toDateString()], ['birthDate' => '14/05/1990'], ['emergencyContactPhone' => '12345']] as $invalid) {
            $this->postJson('/api/club-members', [...$base, ...$invalid])->assertUnprocessable()->assertJsonValidationErrors(array_keys($invalid));
        }

        // Updating its own CIN is allowed; omitted optional fields are preserved; empty strings clear them.
        $this->putJson("/api/club-members/{$id}", [...$base, 'cinNumber' => 'BE123456'])->assertOk()
            ->assertJsonPath('data.birthDate', '1990-05-14')->assertJsonPath('data.emergencyContactName', 'Leila Bennani');
        $this->putJson("/api/club-members/{$id}", [...$base, 'emergencyContactName' => '', 'emergencyContactPhone' => null])->assertOk()
            ->assertJsonPath('data.emergencyContactName', null)->assertJsonPath('data.emergencyContactPhone', null)->assertJsonPath('data.cinNumber', 'BE123456');
    }

    public function test_cin_documents_are_private_and_limited_to_the_member_club(): void
    {
        Storage::fake('local');
        Storage::fake('public');
        [$manager, $club] = $this->manager();
        $member = ClubMember::create(['club_id' => $club->id, 'last_name' => 'Alaoui', 'first_name' => 'Nadia', 'status' => 'ACTIF']);
        $this->actingAs($manager);

        $this->post("/api/club-members/{$member->id}/cin/front", ['file' => $this->png('cin.jpg')], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.cinFront.url', "/api/club-members/{$member->id}/cin/front")->assertJsonPath('data.cinFront.type', 'image');
        $first = $member->refresh()->cin_front_path;
        Storage::disk('local')->assertExists($first);
        $this->assertSame([], Storage::disk('public')->allFiles());

        $this->post("/api/club-members/{$member->id}/cin/back", ['file' => UploadedFile::fake()->create('cin.pdf', 200, 'application/pdf')], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.cinBack.type', 'pdf');
        // Replacing a side removes the previous file.
        $this->post("/api/club-members/{$member->id}/cin/front", ['file' => $this->png('new.png')], ['Accept' => 'application/json'])->assertOk();
        Storage::disk('local')->assertMissing($first);

        $this->get("/api/club-members/{$member->id}/cin/front")->assertOk()->assertHeader('Cache-Control', 'no-store, private');
        $this->post("/api/club-members/{$member->id}/cin/front", ['file' => UploadedFile::fake()->create('cin.exe', 10, 'application/x-msdownload')], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->post("/api/club-members/{$member->id}/cin/front", ['file' => UploadedFile::fake()->create('big.jpg', 6000, 'image/jpeg')], ['Accept' => 'application/json'])->assertUnprocessable()->assertJsonValidationErrors('file');
        $this->get("/api/club-members/{$member->id}/cin/side")->assertNotFound();

        [$otherManager] = $this->manager();
        $this->actingAs($otherManager)->get("/api/club-members/{$member->id}/cin/front")->assertNotFound();
        $this->actingAs($otherManager)->post("/api/club-members/{$member->id}/cin/front", ['file' => $this->png('x.jpg')], ['Accept' => 'application/json'])->assertNotFound();
        $this->actingAs($otherManager)->deleteJson("/api/club-members/{$member->id}/cin/front")->assertNotFound();
        $this->actingAs(User::factory()->create(['role' => User::ROLE_PLAYER]))->get("/api/club-members/{$member->id}/cin/front")->assertNotFound();

        $path = $member->refresh()->cin_front_path;
        $this->actingAs($manager)->deleteJson("/api/club-members/{$member->id}/cin/front")->assertOk()->assertJsonPath('data.cinFront', null);
        Storage::disk('local')->assertMissing($path);
        $this->get("/api/club-members/{$member->id}/cin/front")->assertNotFound();
    }
}
