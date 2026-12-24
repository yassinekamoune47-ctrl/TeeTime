<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ProductOrderItem extends Model
{
    protected $fillable = ['product_order_id', 'product_id', 'product_variant_id', 'product_name_snapshot', 'product_image_snapshot', 'size_snapshot', 'color_snapshot', 'quantity', 'unit_price', 'total_price'];

    protected function casts(): array { return ['quantity' => 'integer', 'unit_price' => 'float', 'total_price' => 'float']; }

    public function order(): BelongsTo { return $this->belongsTo(ProductOrder::class, 'product_order_id'); }

    public function toDto(): array
    {
        return ['productId' => $this->product_id === null ? '' : (string) $this->product_id, 'productName' => $this->product_name_snapshot, 'productImage' => $this->product_image_snapshot ?? '', 'size' => $this->size_snapshot, 'color' => $this->color_snapshot, 'quantity' => (int) $this->quantity, 'unitPrice' => (float) $this->unit_price, 'totalPrice' => (float) $this->total_price];
    }
}
