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
        'last_name', 'first_name', 'gender', 'cin_number', 'birth_date', 'phone', 'email', 'address', 'status',
        'cin_front_path', 'cin_back_path', 'emergency_contact_name', 'emergency_contact_phone',
    ];

    public const CIN_SIDES = ['front', 'back'];

    protected function casts(): array
    {
        return ['birth_date' => 'date'];
    }

    public function cinPath(string $side): ?string
    {
        return $side === 'back' ? $this->cin_back_path : $this->cin_front_path;
    }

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
            'cinNumber' => $this->cin_number,
            'birthDate' => $this->birth_date?->toDateString(),
            'cinFront' => $this->cinDocumentDto('front'),
            'cinBack' => $this->cinDocumentDto('back'),
            'emergencyContactName' => $this->emergency_contact_name,
            'emergencyContactPhone' => $this->emergency_contact_phone,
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

    /** Points to the authenticated download route, never to a public storage URL. */
    private function cinDocumentDto(string $side): ?array
    {
        $path = $this->cinPath($side);
        if (! $path) return null;

        return [
            'url' => "/api/club-members/{$this->id}/cin/{$side}",
            'type' => str_ends_with(strtolower($path), '.pdf') ? 'pdf' : 'image',
        ];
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
