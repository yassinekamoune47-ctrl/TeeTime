<?php

namespace App\Models;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ClubSubscription extends Model
{
    public const PERIODICITIES = ['MONTHLY', 'YEARLY'];

    protected $fillable = [
        'club_member_id', 'club_id', 'membership_id', 'membership_title_snapshot', 'duration_months_snapshot', 'periodicity', 'total_price', 'start_date', 'end_date', 'schedule_version',
    ];

    protected function casts(): array
    {
        return [
            'total_price' => 'decimal:2',
            'duration_months_snapshot' => 'integer',
            'start_date' => 'date:Y-m-d',
            'end_date' => 'date:Y-m-d',
        ];
    }

    public function member(): BelongsTo
    {
        return $this->belongsTo(ClubMember::class, 'club_member_id');
    }

    public function club(): BelongsTo
    {
        return $this->belongsTo(Club::class);
    }

    public function membership(): BelongsTo
    {
        return $this->belongsTo(Membership::class);
    }

    public function dueDates(): HasMany
    {
        return $this->hasMany(ClubSubscriptionDueDate::class)->orderBy('schedule_version')->orderBy('due_date');
    }

    public function revisions(): HasMany
    {
        return $this->hasMany(ClubSubscriptionRevision::class)->latest('created_at');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(ClubSubscriptionPayment::class, 'club_subscription_id');
    }

    public function currentStatus(?CarbonInterface $today = null): string
    {
        $today = $today ? CarbonImmutable::instance($today)->startOfDay() : CarbonImmutable::today();
        $start = CarbonImmutable::parse($this->start_date)->startOfDay();
        $end = CarbonImmutable::parse($this->end_date)->startOfDay();

        if ($start->gt($today)) {
            return 'UPCOMING';
        }
        if ($end->lt($today)) {
            return 'EXPIRED';
        }
        if ($end->lte($today->copy()->addDays((int) config('club_subscriptions.expiring_soon_days', 30)))) {
            return 'EXPIRING_SOON';
        }

        return 'ACTIVE';
    }

    public function toClubSubscriptionDto(bool $includeHistory = true): array
    {
        $member = $this->member;
        $dto = [
            'id' => (string) $this->id,
            'clubMemberId' => (string) $this->club_member_id,
            'memberName' => $member ? trim($member->first_name.' '.$member->last_name) : '',
            'clubId' => (string) $this->club_id,
            'clubName' => $this->club?->localizedName(),
            'periodicity' => $this->periodicity,
            'membershipId' => $this->membership_id ? (string) $this->membership_id : null,
            'membershipTitle' => $this->membership_title_snapshot ?: $this->membership?->localizedTitle(),
            'durationMonths' => $this->duration_months_snapshot,
            'totalPrice' => (float) $this->total_price,
            'startDate' => $this->start_date->toDateString(),
            'endDate' => $this->end_date->toDateString(),
            'status' => $this->currentStatus(),
            'scheduleVersion' => $this->schedule_version,
            'dueDates' => $this->dueDates->where('schedule_version', $this->schedule_version)->map(fn (ClubSubscriptionDueDate $due) => [
                'id' => (string) $due->id,
                'dueDate' => $due->due_date->toDateString(),
                'amount' => (float) $due->amount,
                'status' => 'PLANNED',
            ])->values()->all(),
        ];

        if ($this->relationLoaded('payments')) {
            $dto['paidAmount'] = (float) $this->payments->where('status', 'PAID')->sum(fn (ClubSubscriptionPayment $payment) => (float) $payment->amount);
            $dto['pendingAmount'] = (float) $this->payments->where('status', 'PENDING')->sum(fn (ClubSubscriptionPayment $payment) => (float) $payment->amount);
        }

        if ($includeHistory) {
            $dto['history'] = $this->revisions->map(fn (ClubSubscriptionRevision $revision) => [
                'id' => (string) $revision->id,
                'changedAt' => $revision->created_at?->toISOString(),
                'changedBy' => $revision->changedBy?->name,
                'snapshot' => $revision->snapshot,
            ])->values()->all();
        }

        return $dto;
    }
}
