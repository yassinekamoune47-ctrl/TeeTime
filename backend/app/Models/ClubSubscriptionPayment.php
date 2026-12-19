<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClubSubscriptionPayment extends Model
{
    public const STATUSES = ['PENDING', 'PAID'];

    protected $fillable = [
        'club_id', 'club_subscription_id', 'due_date_id', 'recorded_by_user_id', 'amount', 'currency',
        'status', 'method', 'reference', 'paid_at', 'notes',
    ];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'paid_at' => 'datetime'];
    }

    public function club(): BelongsTo { return $this->belongsTo(Club::class); }
    public function subscription(): BelongsTo { return $this->belongsTo(ClubSubscription::class, 'club_subscription_id'); }
    public function dueDate(): BelongsTo { return $this->belongsTo(ClubSubscriptionDueDate::class, 'due_date_id'); }
    public function recordedBy(): BelongsTo { return $this->belongsTo(User::class, 'recorded_by_user_id'); }

    public function toPaymentDto(): array
    {
        return [
            'id' => (string) $this->id,
            'clubId' => (string) $this->club_id,
            'clubName' => $this->club?->localizedName(),
            'clubSubscriptionId' => (string) $this->club_subscription_id,
            'memberName' => $this->subscription?->member ? trim($this->subscription->member->first_name.' '.$this->subscription->member->last_name) : '',
            'dueDateId' => $this->due_date_id ? (string) $this->due_date_id : null,
            'dueDate' => $this->dueDate?->due_date?->toDateString(),
            'amount' => (float) $this->amount,
            'currency' => $this->currency,
            'status' => $this->status,
            'method' => $this->method,
            'reference' => $this->reference,
            'paidAt' => $this->paid_at?->toISOString(),
            'notes' => $this->notes,
            'createdAt' => $this->created_at?->toISOString(),
            'recordedBy' => $this->recordedBy?->name,
        ];
    }
}
