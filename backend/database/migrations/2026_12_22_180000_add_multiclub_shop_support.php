<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('products', function (Blueprint $table): void {
            $table->foreignId('club_id')->nullable()->after('id')->constrained()->nullOnDelete();
            $table->unsignedInteger('stock')->default(0)->after('price');
            $table->index(['club_id', 'is_active', 'category'], 'products_club_catalog_idx');
        });

        Schema::table('product_orders', function (Blueprint $table): void {
            $table->foreignId('club_id')->nullable()->after('user_id')->constrained()->nullOnDelete();
            $table->string('order_number', 32)->nullable()->unique();
            $table->string('club_name_snapshot')->nullable();
            $table->string('product_name_snapshot')->nullable();
            $table->string('product_image_snapshot')->nullable();
            $table->string('idempotency_key', 64)->nullable();
            $table->boolean('stock_reserved')->default(false);
            $table->timestamp('confirmed_at')->nullable();
            $table->foreignId('confirmed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('delivered_at')->nullable();
            $table->foreignId('delivered_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('cancelled_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->unique(['user_id', 'idempotency_key'], 'product_orders_user_idempotency_unique');
            $table->index(['club_id', 'status', 'created_at'], 'product_orders_club_status_created_idx');
        });

        Schema::create('product_order_items', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('product_order_id')->constrained('product_orders')->cascadeOnDelete();
            $table->foreignId('product_id')->nullable()->constrained('products')->nullOnDelete();
            $table->foreignId('product_variant_id')->nullable()->constrained('product_variants')->nullOnDelete();
            $table->string('product_name_snapshot');
            $table->string('product_image_snapshot')->nullable();
            $table->string('size_snapshot', 20)->nullable();
            $table->string('color_snapshot', 40)->nullable();
            $table->unsignedInteger('quantity');
            $table->decimal('unit_price', 8, 2);
            $table->decimal('total_price', 10, 2);
            $table->timestamps();
            $table->index(['product_order_id', 'id'], 'product_order_items_order_idx');
        });

        DB::table('product_orders')->orderBy('id')->chunkById(200, function ($orders): void {
            foreach ($orders as $order) {
                $product = DB::table('products')->where('id', $order->product_id)->first(['id', 'club_id', 'name', 'image_url']);
                if (! $product) continue;

                $clubName = $product->club_id === null ? null : DB::table('clubs')->where('id', $product->club_id)->value('name');
                $orderNumber = 'TT-LEGACY-'.str_pad((string) $order->id, 12, '0', STR_PAD_LEFT);
                $hasReservedVariantStock = $order->product_variant_id !== null && $order->status !== 'REJECTED';

                DB::table('product_orders')->where('id', $order->id)->update([
                    'club_id' => $product->club_id,
                    'order_number' => $orderNumber,
                    'club_name_snapshot' => $clubName,
                    'product_name_snapshot' => $product->name,
                    'product_image_snapshot' => $product->image_url,
                    'stock_reserved' => $hasReservedVariantStock,
                ]);

                DB::table('product_order_items')->insert([
                    'product_order_id' => $order->id,
                    'product_id' => $product->id,
                    'product_variant_id' => $order->product_variant_id,
                    'product_name_snapshot' => $product->name,
                    'product_image_snapshot' => $product->image_url,
                    'size_snapshot' => $order->size,
                    'color_snapshot' => $order->color,
                    'quantity' => $order->quantity,
                    'unit_price' => $order->unit_price,
                    'total_price' => $order->total_price,
                    'created_at' => $order->created_at ?? now(),
                    'updated_at' => $order->updated_at ?? now(),
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('product_order_items');

        Schema::table('product_orders', function (Blueprint $table): void {
            $table->dropIndex('product_orders_club_status_created_idx');
            $table->dropUnique('product_orders_user_idempotency_unique');
            $table->dropConstrainedForeignId('confirmed_by_user_id');
            $table->dropConstrainedForeignId('delivered_by_user_id');
            $table->dropConstrainedForeignId('cancelled_by_user_id');
            $table->dropConstrainedForeignId('club_id');
            $table->dropUnique(['order_number']);
            $table->dropColumn([
                'order_number', 'club_name_snapshot', 'product_name_snapshot', 'product_image_snapshot',
                'idempotency_key', 'stock_reserved', 'confirmed_at', 'delivered_at', 'cancelled_at',
            ]);
        });

        Schema::table('products', function (Blueprint $table): void {
            $table->dropIndex('products_club_catalog_idx');
            $table->dropConstrainedForeignId('club_id');
            $table->dropColumn('stock');
        });
    }
};
