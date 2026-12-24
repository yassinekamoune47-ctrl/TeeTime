<?php

namespace Tests\Feature;

use App\Models\Club;
use App\Models\Product;
use App\Models\ProductVariant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MultiClubShopTest extends TestCase
{
    use RefreshDatabase;

    private function managerWithClub(string $suffix): array
    {
        $manager = User::factory()->create(['role' => 'MANAGER', 'status' => 'ACTIVE']);
        $club = Club::create(['name' => "Club {$suffix}", 'city' => 'Casablanca', 'address' => 'Adresse de test', 'owner_id' => $manager->id, 'status' => 'ACTIVE']);
        return [$manager, $club];
    }

    public function test_manager_can_create_a_product_in_their_server_assigned_club(): void
    {
        [$manager, $club] = $this->managerWithClub('One');
        $this->actingAs($manager, 'sanctum')->postJson('/api/products', ['name' => 'Balles', 'category' => 'BALLS', 'price' => 25, 'stock' => 8, 'clubId' => 999, 'isActive' => true])
            ->assertCreated()->assertJsonPath('data.clubId', (string) $club->id)->assertJsonPath('data.stock', 8);
        $this->assertDatabaseHas('products', ['name' => 'Balles', 'club_id' => $club->id]);
    }

    public function test_manager_cannot_manage_products_or_orders_from_another_club(): void
    {
        [$managerA] = $this->managerWithClub('A');
        [, $clubB] = $this->managerWithClub('B');
        $product = Product::create(['name' => 'Sac', 'category' => 'BAGS', 'price' => 100, 'stock' => 2, 'club_id' => $clubB->id, 'is_active' => true]);
        $this->actingAs($managerA, 'sanctum')->postJson("/api/products/{$product->id}", ['name' => 'Modifié'])->assertNotFound();
        $this->actingAs($managerA, 'sanctum')->getJson('/api/products/manage')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_manager_shop_returns_only_its_club_products_and_admin_keeps_global_visibility(): void
    {
        [$managerA, $clubA] = $this->managerWithClub('Visible A');
        [, $clubB] = $this->managerWithClub('Hidden B');
        $productA = Product::create(['name' => 'Produit A', 'category' => 'BALLS', 'price' => 25, 'stock' => 3, 'club_id' => $clubA->id, 'is_active' => true]);
        Product::create(['name' => 'Produit B', 'category' => 'BAGS', 'price' => 100, 'stock' => 1, 'club_id' => $clubB->id, 'is_active' => true]);

        $this->actingAs($managerA, 'sanctum')->getJson('/api/products/manage')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', (string) $productA->id);

        $customer = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $orderA = $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', [
            'items' => [['productId' => $productA->id, 'quantity' => 1]],
            'deliveryFullName' => 'Client Test', 'deliveryPhone' => '0600000000',
            'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue Test',
        ])->assertCreated()->json('data');
        $productB = Product::where('club_id', $clubB->id)->firstOrFail();
        $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', [
            'items' => [['productId' => $productB->id, 'quantity' => 1]],
            'deliveryFullName' => 'Client Test', 'deliveryPhone' => '0600000000',
            'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue Test',
        ])->assertCreated();
        $this->actingAs($managerA, 'sanctum')->getJson('/api/product-orders')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $orderA['id']);

        $admin = User::factory()->create(['role' => 'ADMIN', 'status' => 'ACTIVE']);
        $this->actingAs($admin, 'sanctum')->getJson('/api/products/manage')
            ->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($admin, 'sanctum')->getJson('/api/product-orders')
            ->assertOk()->assertJsonCount(2, 'data');
    }

    public function test_checkout_recalculates_prices_and_reserves_stock_then_cancel_restores_it_once(): void
    {
        [, $club] = $this->managerWithClub('Checkout');
        $customer = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $product = Product::create(['name' => 'Balles', 'category' => 'BALLS', 'price' => 30, 'stock' => 5, 'club_id' => $club->id, 'is_active' => true]);
        $response = $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', [
            'items' => [['productId' => $product->id, 'quantity' => 2]], 'idempotencyKey' => 'checkout-test-001',
            'deliveryFullName' => 'Test Player', 'deliveryPhone' => '0600000000', 'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue Test',
        ])->assertCreated()->assertJsonPath('data.totalPrice', 60)->assertJsonPath('data.status', 'PENDING');
        $orderId = $response->json('data.id');
        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => 3]);
        $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', [
            'items' => [['productId' => $product->id, 'quantity' => 2]], 'idempotencyKey' => 'checkout-test-001',
            'deliveryFullName' => 'Test Player', 'deliveryPhone' => '0600000000', 'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue Test',
        ])->assertOk()->assertJsonPath('data.id', $orderId);
        $this->assertDatabaseCount('product_orders', 1);
        $this->actingAs($club->owner, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $orderId, 'status' => 'CANCELLED'])->assertOk();
        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => 5]);
        $this->actingAs($club->owner, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $orderId, 'status' => 'CANCELLED'])->assertUnprocessable();
        $this->assertDatabaseHas('products', ['id' => $product->id, 'stock' => 5]);
    }

    public function test_order_transitions_and_manager_order_isolation_are_enforced(): void
    {
        [$managerA, $clubA] = $this->managerWithClub('Workflow A');
        [$managerB] = $this->managerWithClub('Workflow B');
        $customer = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $product = Product::create(['name' => 'Gant', 'category' => 'GLOVES', 'price' => 50, 'stock' => 4, 'club_id' => $clubA->id, 'is_active' => true]);
        $order = $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', ['items' => [['productId' => $product->id, 'quantity' => 1]], 'deliveryFullName' => 'Test', 'deliveryPhone' => '0600000000', 'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue'])->assertCreated()->json('data');
        $this->actingAs($managerB, 'sanctum')->getJson('/api/product-orders')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($managerB, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $order['id'], 'status' => 'CONFIRMED'])->assertNotFound();
        $this->actingAs($managerA, 'sanctum')->getJson('/api/product-orders/manager-summary')->assertOk()->assertJsonPath('data.pendingOrders', 1)->assertJsonPath('data.activeProducts', 1)->assertJsonPath('data.confirmedAmount', 0);
        $this->actingAs($managerA, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $order['id'], 'status' => 'CONFIRMED'])->assertOk()->assertJsonPath('data.status', 'CONFIRMED');
        $this->actingAs($managerA, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $order['id'], 'status' => 'DELIVERED'])->assertOk()->assertJsonPath('data.status', 'DELIVERED');
        $this->actingAs($managerA, 'sanctum')->putJson('/api/product-orders/update-status', ['id' => $order['id'], 'status' => 'DELIVERED'])->assertUnprocessable();
    }

    public function test_variant_checkout_rejects_quantity_over_stock(): void
    {
        [, $club] = $this->managerWithClub('Variant');
        $customer = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $product = Product::create(['name' => 'Polo', 'category' => 'APPAREL', 'price' => 200, 'stock' => 0, 'club_id' => $club->id, 'is_active' => true]);
        $variant = ProductVariant::create(['product_id' => $product->id, 'size' => 'M', 'color' => 'Vert', 'stock' => 1]);
        $this->actingAs($customer, 'sanctum')->postJson('/api/product-orders', ['items' => [['productId' => $product->id, 'variantId' => $variant->id, 'quantity' => 2]], 'deliveryFullName' => 'Test', 'deliveryPhone' => '0600000000', 'deliveryCity' => 'Rabat', 'deliveryAddress' => '1 Rue'])->assertUnprocessable();
        $this->assertDatabaseHas('product_variants', ['id' => $variant->id, 'stock' => 1]);
    }
}
