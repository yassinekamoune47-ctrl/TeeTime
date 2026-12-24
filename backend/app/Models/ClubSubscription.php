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
        return $this->belongsTo(ClubMember::class, 'club_member_id')->withTrashed();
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

    /**
     * What is owed and what has been settled on this subscription.
     * Drafts are held against the balance so the same money is never recorded twice,
     * but only validated (comptabilisé) payments move the payment status.
     */
    public function settlement(): array
    {
        $payments = $this->relationLoaded('payments') ? $this->payments : $this->payments()->get();
        $total = round((float) $this->total_price, 2);
        $posted = round((float) $payments->where('status', ClubSubscriptionPayment::STATUS_POSTED)
            ->sum(fn (ClubSubscriptionPayment $payment) => (float) $payment->amount), 2);
        $draft = round((float) $payments->where('status', ClubSubscriptionPayment::STATUS_DRAFT)
            ->sum(fn (ClubSubscriptionPayment $payment) => (float) $payment->amount), 2);

        return [
            'totalPrice' => $total,
            'paidAmount' => $posted,
            'pendingAmount' => $draft,
            'remainingAmount' => round(max(0, $total - $posted - $draft), 2),
            // Half a centime of slack keeps rounding from hiding a fully settled subscription.
            'paymentStatus' => $posted < 0.005 ? 'UNPAID' : ($posted + 0.005 >= $total ? 'PAID' : 'PARTIAL'),
        ];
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
            $dto = array_merge($dto, $this->settlement());
            $dto['payments'] = $this->payments
                ->sortByDesc(fn (ClubSubscriptionPayment $payment) => $payment->created_at)
                ->map(fn (ClubSubscriptionPayment $payment) => $payment->toPaymentDto())
                ->values()->all();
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
