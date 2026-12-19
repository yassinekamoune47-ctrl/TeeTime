<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClubSubscriptionRevision extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = ['club_subscription_id', 'changed_by_user_id', 'snapshot'];

    protected function casts(): array
    {
        return ['snapshot' => 'array', 'created_at' => 'datetime'];
    }

    public function subscription(): BelongsTo
    {
        return $this->belongsTo(ClubSubscription::class, 'club_subscription_id');
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by_user_id');
    }
}
