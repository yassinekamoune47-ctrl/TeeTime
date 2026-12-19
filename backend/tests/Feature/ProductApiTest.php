<?php

namespace Tests\Feature;

use App\Models\Product;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ProductApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_products_endpoint_returns_active_products(): void
    {
        Product::create(['name' => 'Ball', 'description' => 'd', 'category' => 'BALLS', 'price' => 10, 'image_url' => '', 'is_active' => true]);
        Product::create(['name' => 'Hidden', 'description' => 'd', 'category' => 'BALLS', 'price' => 10, 'image_url' => '', 'is_active' => false]);

        $res = $this->getJson('/api/products');

        $res->assertOk()->assertJsonPath('success', true);
        $this->assertCount(1, $res->json('data'));
        $this->assertSame('Ball', $res->json('data.0.name'));
    }
}
