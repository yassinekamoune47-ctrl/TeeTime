<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClubSubscriptionPayment extends Model
{
    /**
     * A payment is recorded as a draft (brouillon), then validated to become comptabilisé.
     * The stored values predate that wording: PENDING is the draft, PAID the validated one.
     */
    public const STATUS_DRAFT = 'PENDING';

    public const STATUS_POSTED = 'PAID';

    public const STATUSES = [self::STATUS_DRAFT, self::STATUS_POSTED];

    /** AUTRE carries its own label in method_detail. */
    public const METHODS = ['ESPECES', 'CARTE', 'VIREMENT', 'CHEQUE', 'AUTRE'];

    public const ATTACHMENT_MIMES = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];

    public const ATTACHMENT_MAX_KB = 5120;

    protected $fillable = [
        'club_id', 'club_subscription_id', 'due_date_id', 'recorded_by_user_id', 'amount', 'currency',
        'status', 'method', 'method_detail', 'reference', 'attachment_path', 'paid_at', 'notes',
    ];

    protected function casts(): array
    {
        return ['amount' => 'decimal:2', 'paid_at' => 'datetime'];
    }

    public function club(): BelongsTo { return $this->belongsTo(Club::class); }
    public function subscription(): BelongsTo { return $this->belongsTo(ClubSubscription::class, 'club_subscription_id'); }
    public function dueDate(): BelongsTo { return $this->belongsTo(ClubSubscriptionDueDate::class, 'due_date_id'); }
    public function recordedBy(): BelongsTo { return $this->belongsTo(User::class, 'recorded_by_user_id'); }

    public function isDraft(): bool
    {
        return $this->status === self::STATUS_DRAFT;
    }

    public function toPaymentDto(): array
    {
        return [
            'id' => (string) $this->id,
            'clubId' => (string) $this->club_id,
            'clubName' => $this->club?->localizedName(),
            'clubSubscriptionId' => (string) $this->club_subscription_id,
            'memberName' => $this->subscription?->member ? trim($this->subscription->member->first_name.' '.$this->subscription->member->last_name) : '',
            'subscriptionTitle' => $this->subscription?->membership_title_snapshot ?: $this->subscription?->membership?->localizedTitle(),
            'dueDateId' => $this->due_date_id ? (string) $this->due_date_id : null,
            'dueDate' => $this->dueDate?->due_date?->toDateString(),
            'amount' => (float) $this->amount,
            'currency' => $this->currency,
            'status' => $this->status,
            'method' => $this->method,
            'methodDetail' => $this->method_detail,
            'reference' => $this->reference,
            'attachment' => $this->attachmentDto(),
            'paidAt' => $this->paid_at?->toISOString(),
            'notes' => $this->notes,
            'createdAt' => $this->created_at?->toISOString(),
            'recordedBy' => $this->recordedBy?->name,
        ];
    }

    /** Points to the authenticated download route, never to a public storage URL. */
    private function attachmentDto(): ?array
    {
        if (! $this->attachment_path) {
            return null;
        }

        return [
            'url' => "/api/club-payments/{$this->id}/attachment",
            'type' => str_ends_with(strtolower($this->attachment_path), '.pdf') ? 'pdf' : 'image',
            'name' => basename($this->attachment_path),
        ];
    }
}
