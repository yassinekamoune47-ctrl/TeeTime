<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ClubSubscriptionDueDate extends Model
{
    protected $fillable = ['club_subscription_id', 'schedule_version', 'due_date', 'amount'];

    protected function casts(): array
    {
        return ['due_date' => 'date:Y-m-d', 'amount' => 'decimal:2'];
    }

    public function subscription(): BelongsTo
    {
        return $this->belongsTo(ClubSubscription::class, 'club_subscription_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(ClubSubscriptionPayment::class, 'due_date_id');
    }
}
