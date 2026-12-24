<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Product extends Model
{
    protected $fillable = [
        'name',
        'club_id',
        'description',
        'category',
        'price',
        'stock',
        'image_url',
        'hover_image_url',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'price' => 'float',
            'stock' => 'integer',
            'is_active' => 'boolean',
        ];
    }

    public function orders(): HasMany
    {
        return $this->hasMany(ProductOrder::class);
    }

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }

    public function variants(): HasMany
    {
        return $this->hasMany(ProductVariant::class)->orderBy('id');
    }

    public function isPriceOnRequest(): bool
    {
        return $this->price === null;
    }

    public function toDto(): array
    {
        return [
            'id' => (string) $this->id,
            'clubId' => $this->club_id === null ? null : (string) $this->club_id,
            'clubName' => $this->relationLoaded('club') ? $this->club?->name : null,
            'name' => $this->name,
            'description' => $this->description ?? '',
            'category' => $this->category,
            'price' => $this->price === null ? null : (float) $this->price,
            'priceOnRequest' => $this->isPriceOnRequest(),
            'imageUrl' => $this->image_url ?? '',
            'hoverImageUrl' => $this->hover_image_url ?? '',
            'isActive' => (bool) $this->is_active,
            'stock' => (int) ($this->stock ?? 0),
            'availableStock' => $this->variants->isNotEmpty()
                ? (int) $this->variants->sum('stock')
                : (int) ($this->stock ?? 0),
            'variants' => $this->relationLoaded('variants')
                ? $this->variants->map(fn (ProductVariant $variant) => $variant->toDto())->values()->all()
                : [],
            'createdAt' => $this->created_at?->toISOString() ?? '',
        ];
    }
}
