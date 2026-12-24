<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class ClubMember extends Model
{
    use SoftDeletes;

    public const STATUSES = ['ACTIF', 'EN_ATTENTE_PAIEMENT', 'EXPIRE', 'SUSPENDU'];

    protected $fillable = [
        'club_id', 'user_id', 'created_by', 'creation_source', 'membership_id', 'membership_price_snapshot', 'membership_duration_months_snapshot',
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

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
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
            'createdBy' => $this->creator?->name,
            'createdById' => $this->created_by ? (string) $this->created_by : null,
            'creationSource' => $this->creation_source,
            'clubId' => (string) $this->club_id,
            'clubName' => $this->club?->localizedName(),
            'history' => $includeHistory ? $this->historyDto() : [],
        ];

        if ($this->relationLoaded('clubSubscriptions')) {
            $subscriptions = $this->clubSubscriptions
                ->sortByDesc('start_date')
                ->map(fn (ClubSubscription $subscription) => $subscription->toClubSubscriptionDto(false))
                ->values()->all();
            $dto['subscriptions'] = $subscriptions;
            $dto['settlement'] = self::settlementTotals($subscriptions);
        }

        return $dto;
    }

    /**
     * Rolls every subscription of the member into one balance for the fiche adhérent.
     * A member counts as PARTIAL as soon as one subscription is, so a half-settled year
     * is never shown as fully paid.
     *
     * @param  array<int, array<string, mixed>>  $subscriptions  DTOs carrying a settlement block.
     */
    private static function settlementTotals(array $subscriptions): array
    {
        $priced = array_values(array_filter($subscriptions, fn (array $item) => array_key_exists('paymentStatus', $item)));
        $sum = fn (string $key) => round(array_sum(array_map(fn (array $item) => (float) ($item[$key] ?? 0), $priced)), 2);
        $total = $sum('totalPrice');
        $paid = $sum('paidAmount');
        $statuses = array_column($priced, 'paymentStatus');

        return [
            'totalPrice' => $total,
            'paidAmount' => $paid,
            'pendingAmount' => $sum('pendingAmount'),
            'remainingAmount' => $sum('remainingAmount'),
            'subscriptionCount' => count($priced),
            'paymentStatus' => match (true) {
                $priced === [] => 'NONE',
                in_array('PARTIAL', $statuses, true) => 'PARTIAL',
                in_array('UNPAID', $statuses, true) => in_array('PAID', $statuses, true) ? 'PARTIAL' : 'UNPAID',
                default => 'PAID',
            },
        ];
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
