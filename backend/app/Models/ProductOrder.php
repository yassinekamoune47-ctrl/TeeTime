<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ProductOrder extends Model
{
    protected $fillable = [
        'user_id', 'club_id', 'order_number', 'club_name_snapshot', 'product_name_snapshot', 'product_image_snapshot',
        'idempotency_key', 'stock_reserved', 'confirmed_at', 'confirmed_by_user_id', 'delivered_at', 'delivered_by_user_id',
        'cancelled_at', 'cancelled_by_user_id', 'product_id', 'product_variant_id', 'size', 'color', 'quantity',
        'unit_price', 'total_price', 'status', 'notes', 'payment_status', 'paid_at', 'delivery_full_name',
        'delivery_phone', 'delivery_city', 'delivery_address', 'delivery_details',
    ];

    protected function casts(): array
    {
        return ['quantity' => 'integer', 'unit_price' => 'float', 'total_price' => 'float', 'paid_at' => 'datetime', 'stock_reserved' => 'boolean', 'confirmed_at' => 'datetime', 'delivered_at' => 'datetime', 'cancelled_at' => 'datetime'];
    }

    public function user(): BelongsTo { return $this->belongsTo(User::class); }
    public function product(): BelongsTo { return $this->belongsTo(Product::class); }
    public function variant(): BelongsTo { return $this->belongsTo(ProductVariant::class, 'product_variant_id'); }
    public function items(): HasMany { return $this->hasMany(ProductOrderItem::class); }

    public function toDto(): array
    {
        $user = $this->user;
        $product = $this->product;
        $items = $this->relationLoaded('items') && $this->items->isNotEmpty()
            ? $this->items->map(fn (ProductOrderItem $item) => $item->toDto())->values()->all()
            : [[
                'productId' => $product ? (string) $product->id : '',
                'productName' => $this->product_name_snapshot ?? $product?->name ?? 'Produit supprimé',
                'productImage' => $this->product_image_snapshot ?? $product?->image_url ?? '',
                'size' => $this->size, 'color' => $this->color, 'quantity' => (int) $this->quantity,
                'unitPrice' => (float) $this->unit_price, 'totalPrice' => (float) $this->total_price,
            ]];

        return [
            'id' => (string) $this->id,
            'orderNumber' => $this->order_number ?? ('TT-LEGACY-'.str_pad((string) $this->id, 12, '0', STR_PAD_LEFT)),
            'clubId' => $this->club_id === null ? null : (string) $this->club_id,
            'clubName' => $this->club_name_snapshot ?? $product?->club?->name,
            'status' => $this->status,
            'items' => $items,
            'quantity' => (int) $this->quantity,
            'unitPrice' => (float) $this->unit_price,
            'totalPrice' => (float) $this->total_price,
            'amountDue' => round((float) $this->total_price, 2),
            'size' => $this->size, 'color' => $this->color, 'notes' => $this->notes ?? '',
            'paymentStatus' => $this->payment_status ?? 'UNPAID', 'paidAt' => $this->paid_at?->toISOString(),
            'deliveryFullName' => $this->delivery_full_name, 'deliveryPhone' => $this->delivery_phone,
            'deliveryCity' => $this->delivery_city, 'deliveryAddress' => $this->delivery_address,
            'deliveryDetails' => $this->delivery_details,
            'productId' => $product ? (string) $product->id : '',
            'productName' => $this->product_name_snapshot ?? $product?->name ?? 'Produit supprimé',
            'productImage' => $this->product_image_snapshot ?? $product?->image_url ?? '',
            'productCategory' => $product?->category ?? '',
            'playerName' => $user ? ($user->first_name ? "{$user->first_name} {$user->last_name}" : $user->name) : 'Joueur',
            'playerEmail' => $user?->email ?? '',
            'createdAt' => $this->created_at?->toISOString() ?? '',
        ];
    }
}
