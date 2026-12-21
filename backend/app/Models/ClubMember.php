<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ClubMember extends Model
{
    public const STATUSES = ['ACTIF', 'EN_ATTENTE_PAIEMENT', 'EXPIRE', 'SUSPENDU'];

    protected $fillable = [
        'club_id', 'user_id', 'membership_id', 'membership_price_snapshot', 'membership_duration_months_snapshot',
        'last_name', 'first_name', 'gender', 'phone', 'email', 'address', 'status',
    ];

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function membership(): BelongsTo
    {
        return $this->belongsTo(Membership::class);
    }

    public function clubSubscriptions(): HasMany
    {
        return $this->hasMany(ClubSubscription::class);
    }

    public function toMemberDto(bool $includeHistory = true): array
    {
        $dto = [
            'id' => (string) $this->id,
            'lastName' => $this->last_name,
            'firstName' => $this->first_name,
            'gender' => $this->gender,
            'fullName' => trim($this->first_name.' '.$this->last_name),
            'phone' => $this->phone,
            'email' => $this->email,
            'address' => $this->address,
            'status' => $this->status,
            'membershipId' => $this->membership_id ? (string) $this->membership_id : null,
            'membershipType' => $this->membership?->localizedTitle(),
            'membershipPrice' => $this->membership_price_snapshot !== null ? (float) $this->membership_price_snapshot : ($this->membership ? (float) $this->membership->price : null),
            'membershipDurationMonths' => $this->membership_duration_months_snapshot ?? $this->membership?->duration_months,
            'createdAt' => $this->created_at?->toISOString(),
            'clubId' => (string) $this->club_id,
            'clubName' => $this->club?->localizedName(),
            'history' => $includeHistory ? $this->historyDto() : [],
        ];

        if ($this->relationLoaded('clubSubscriptions')) {
            $dto['subscriptions'] = $this->clubSubscriptions
                ->sortByDesc('start_date')
                ->map(fn (ClubSubscription $subscription) => $subscription->toClubSubscriptionDto(false))
                ->values()->all();
        }

        return $dto;
    }

    private function historyDto(): array
    {
        if (! $this->user) return [];

        return $this->user->membershipRequests()
            ->whereHas('membership', fn ($query) => $query->where('club_id', $this->club_id))
            ->with(['membership.club'])
            ->latest()
            ->get()
            ->map(fn (MembershipRequest $item) => $item->toRequestDto())
            ->values()
            ->all();
    }
}
