<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\Membership;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\Reservation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SafeDeletionTest extends TestCase
{
    use RefreshDatabase;

    public function test_delete_endpoints_preserve_orders_reservations_and_membership_history(): void
    {
        $this->assertSame(':memory:', config('database.connections.sqlite.database'));
        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $manager = User::factory()->create(['role' => User::ROLE_MANAGER, 'status' => 'ACTIVE']);
        $player = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $disposable = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $club = Club::create(['name' => 'Linked club', 'city' => 'Rabat', 'address' => 'Test', 'owner_id' => $manager->id]);
        $course = GolfCourse::create(['name' => 'Linked course', 'club_id' => $club->id, 'location' => 'Rabat', 'number_of_holes' => 18]);
        $product = Product::create(['name' => 'Ordered product', 'price' => 100]);
        $unrelated = Product::create(['name' => 'Unrelated product', 'price' => 101]);
        $empty = Product::create(['name' => 'Empty product', 'price' => 102]);
        $variant = ProductVariant::create(['product_id' => $product->id, 'size' => 'M', 'color' => 'Blue', 'stock' => 2]);
        $emptyClub = Club::create(['name' => 'Empty club', 'city' => 'Rabat', 'address' => 'Test']);
        $emptyCourse = GolfCourse::create(['name' => 'Empty course', 'club_id' => $emptyClub->id, 'location' => 'Rabat', 'number_of_holes' => 18]);
        $offer = Membership::create(['club_id' => $club->id, 'title' => 'Linked offer', 'price' => 999, 'status' => 'ACTIVE']);
        $freeOffer = Membership::create(['club_id' => $club->id, 'title' => 'Empty offer', 'price' => 899, 'status' => 'ACTIVE']);
        $reservation = Reservation::create(['user_id' => $player->id, 'golf_course_id' => $course->id, 'status' => 'PENDING']);
        $order = DB::table('product_orders')->insertGetId([
            'user_id' => $player->id, 'product_id' => $product->id, 'product_variant_id' => $variant->id,
        ]);
        $request = DB::table('membership_requests')->insertGetId(['user_id' => $player->id, 'membership_id' => $offer->id]);

        $this->deleteJson("/api/products/{$empty->id}")->assertUnauthorized();
        $this->actingAs($player)->deleteJson("/api/products/{$empty->id}")->assertForbidden();
        $this->deleteJson("/api/users/{$disposable->id}")->assertForbidden();

        $this->actingAs($admin);
        $this->deleteJson("/api/products/{$product->id}")->assertConflict();
        $this->putJson("/api/products/{$product->id}/variants", ['variants' => []])->assertConflict();
        $this->deleteJson("/api/courses/delete/{$course->id}")->assertConflict();
        $this->deleteJson("/api/clubs/{$club->id}")->assertConflict();
        $this->actingAs($manager)->deleteJson("/api/memberships/{$offer->id}")->assertConflict();
        $this->actingAs($admin);
        $this->deleteJson("/api/users/{$player->id}")->assertConflict();
        $this->deleteJson("/api/users/{$admin->id}")->assertConflict();

        $this->deleteJson("/api/reservations/{$reservation->id}")->assertOk();
        $this->deleteJson("/api/products/{$empty->id}")->assertOk();
        $this->deleteJson("/api/users/{$disposable->id}")->assertOk();
        $this->actingAs($manager)->deleteJson("/api/memberships/{$freeOffer->id}")->assertOk();
        $this->actingAs($admin);
        $this->deleteJson("/api/courses/delete/{$emptyCourse->id}")->assertOk();
        $this->deleteJson("/api/clubs/{$emptyClub->id}")->assertOk();

        $this->assertDatabaseHas('reservations', ['id' => $reservation->id, 'status' => 'CANCELLED']);
        $this->assertDatabaseHas('product_orders', ['id' => $order, 'product_id' => $product->id, 'product_variant_id' => $variant->id]);
        $this->assertDatabaseHas('membership_requests', ['id' => $request, 'membership_id' => $offer->id]);
        $this->assertDatabaseHas('products', ['id' => $unrelated->id, 'name' => 'Unrelated product', 'price' => 101]);
        $this->assertDatabaseMissing('products', ['id' => $empty->id]);
        $this->assertDatabaseMissing('users', ['id' => $disposable->id]);
        $this->getJson('/api/admin/membership-offers')->assertOk()->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.title', 'Linked offer');
    }
}
