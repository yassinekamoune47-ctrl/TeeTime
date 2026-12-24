<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\Membership;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ClubSubscriptionController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    private const STATUSES = ['UPCOMING', 'ACTIVE', 'EXPIRING_SOON', 'EXPIRED'];

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        if (! $this->authorized($user) || (! $this->clubs->isAdmin($user) && ! $club)) {
            return $this->errorResponse('Access denied.', 403);
        }

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'clubId' => $this->clubs->isAdmin($user) ? ['nullable', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'periodicity' => ['nullable', Rule::in(ClubSubscription::PERIODICITIES)],
            'status' => ['nullable', Rule::in(self::STATUSES)],
            'expiresFrom' => ['nullable', 'date'],
            'expiresTo' => ['nullable', 'date', 'after_or_equal:expiresFrom'],
            'page' => ['nullable', 'integer', 'min:1'],
            'perPage' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = ClubSubscription::with(['member', 'club', 'dueDates']);
        if (! $this->clubs->isAdmin($user)) {
            $query->where('club_id', $club->id);
        } elseif ($selectedClub = $filters['clubId'] ?? null) {
            $query->where('club_id', $selectedClub);
        }
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->whereHas('member', fn (Builder $member) => $member
                ->where('first_name', 'like', "%{$search}%")
                ->orWhere('last_name', 'like', "%{$search}%"));
        }
        if ($periodicity = $filters['periodicity'] ?? null) {
            $query->where('periodicity', $periodicity);
        }
        if ($expiresFrom = $filters['expiresFrom'] ?? null) {
            $query->whereDate('end_date', '>=', $expiresFrom);
        }
        if ($expiresTo = $filters['expiresTo'] ?? null) {
            $query->whereDate('end_date', '<=', $expiresTo);
        }
        if ($status = $filters['status'] ?? null) {
            $this->applyStatusFilter($query, $status);
        }

        $paginator = $query->orderByDesc('end_date')->orderByDesc('id')->paginate($filters['perPage'] ?? 10);
        $summaryQuery = ClubSubscription::query();
        if (! $this->clubs->isAdmin($user)) $summaryQuery->where('club_id', $club->id);
        elseif ($selectedClub = $filters['clubId'] ?? null) $summaryQuery->where('club_id', $selectedClub);
        $summary = ['total' => (clone $summaryQuery)->count()];
        foreach (['ACTIVE', 'UPCOMING', 'EXPIRED'] as $summaryStatus) {
            $statusQuery = clone $summaryQuery;
            $this->applyStatusFilter($statusQuery, $summaryStatus);
            $summary[strtolower($summaryStatus)] = $statusQuery->count();
        }

        return $this->successResponse($paginator->getCollection()
            ->map(fn (ClubSubscription $subscription) => $subscription->toClubSubscriptionDto(false))->all(), extra: [
                'pagination' => [
                    'currentPage' => $paginator->currentPage(),
                    'perPage' => $paginator->perPage(),
                    'total' => $paginator->total(),
                    'lastPage' => $paginator->lastPage(),
                ],
                'summary' => $summary,
                'clubs' => $this->clubs->isAdmin($user)
                    ? Club::orderBy('name')->get()->map(fn (Club $item) => ['id' => (string) $item->id, 'name' => $item->localizedName()])->values()->all()
                    : [],
            ]);
    }

    public function members(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        if (! $this->authorized($user) || (! $this->clubs->isAdmin($user) && ! $club)) {
            return $this->errorResponse('Access denied.', 403);
        }

        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'clubId' => $this->clubs->isAdmin($user) ? ['nullable', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'page' => ['nullable', 'integer', 'min:1'],
            'perPage' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $query = ClubMember::with('club');
        if (! $this->clubs->isAdmin($user)) {
            $query->where('club_id', $club->id);
        } elseif ($selectedClub = $filters['clubId'] ?? null) {
            $query->where('club_id', $selectedClub);
        }
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(fn (Builder $member) => $member->where('first_name', 'like', "%{$search}%")
                ->orWhere('last_name', 'like', "%{$search}%"));
        }

        $paginator = $query->orderBy('last_name')->orderBy('first_name')->paginate($filters['perPage'] ?? 20);

        return $this->successResponse($paginator->getCollection()->map(fn (ClubMember $member) => [
            'id' => (string) $member->id,
            'fullName' => trim($member->first_name.' '.$member->last_name),
            'clubId' => (string) $member->club_id,
            'clubName' => $member->club?->localizedName(),
        ])->all(), extra: ['pagination' => [
            'currentPage' => $paginator->currentPage(),
            'perPage' => $paginator->perPage(),
            'total' => $paginator->total(),
            'lastPage' => $paginator->lastPage(),
        ]]);
    }

    public function formulas(Request $request): JsonResponse
    {
        $user = $request->user();
        $managerClub = $this->managerClub($user);
        if (! $this->authorized($user) || (! $this->clubs->isAdmin($user) && ! $managerClub)) {
            return $this->errorResponse('Access denied.', 403);
        }
        $filters = $request->validate([
            'clubId' => $this->clubs->isAdmin($user) ? ['required', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
        ]);
        $clubId = $this->clubs->isAdmin($user) ? $filters['clubId'] : $managerClub->id;

        $items = Membership::query()->where('club_id', $clubId)->where('status', 'ACTIVE')
            ->whereIn('duration_months', Membership::ALLOWED_DURATIONS)->orderBy('duration_months')->get()
            ->map(fn (Membership $membership) => $membership->toMembershipDto())->values();

        return $this->successResponse($items->all());
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $managerClub = $this->managerClub($user);
        if (! $this->authorized($user) || (! $this->clubs->isAdmin($user) && ! $managerClub)) {
            return $this->errorResponse('Access denied.', 403);
        }

        $data = $request->validate([
            'clubMemberId' => ['required', 'integer', 'exists:club_members,id'],
            'membershipId' => ['required', 'integer', 'exists:memberships,id'],
            'startDate' => ['required', 'date_format:Y-m-d'],
            'dueDates' => ['required', 'array', 'min:1', 'max:60'],
            'dueDates.*.dueDate' => ['required', 'date'],
            'dueDates.*.amount' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
        ]);
        $member = ClubMember::with('club')->findOrFail($data['clubMemberId']);
        if (! $this->clubs->isAdmin($user) && (int) $member->club_id !== (int) $managerClub->id) {
            return $this->errorResponse('Member not found.', 404);
        }

        $membership = Membership::query()->whereKey($data['membershipId'])->where('club_id', $member->club_id)
            ->where('status', 'ACTIVE')->whereIn('duration_months', Membership::ALLOWED_DURATIONS)->first();
        if (! $membership) {
            return $this->errorResponse('The selected formula is not active for this club.', 422);
        }
        $dueTotal = array_sum(array_map(fn (array $due) => (int) round(((float) $due['amount']) * 100), $data['dueDates']));
        if ($dueTotal !== (int) round(((float) $membership->price) * 100)) {
            return $this->errorResponse('Planned due dates must equal the selected formula price.', 422);
        }
        $startDate = CarbonImmutable::parse($data['startDate'])->startOfDay();
        $endDate = $startDate->addMonthsNoOverflow((int) $membership->duration_months);

        $subscription = DB::transaction(function () use ($data, $member, $membership, $startDate, $endDate, $user) {
            $subscription = ClubSubscription::create([
                'club_member_id' => $member->id,
                'club_id' => $member->club_id,
                'membership_id' => $membership->id,
                'membership_title_snapshot' => $membership->localizedTitle(),
                'duration_months_snapshot' => $membership->duration_months,
                'periodicity' => $membership->duration_months < 12 ? 'MONTHLY' : 'YEARLY',
                'total_price' => $membership->price,
                'start_date' => $startDate->toDateString(),
                'end_date' => $endDate->toDateString(),
                'schedule_version' => 1,
            ]);
            $member->update([
                'membership_id' => $membership->id,
                'membership_price_snapshot' => $membership->price,
                'membership_duration_months_snapshot' => $membership->duration_months,
            ]);
            $subscription->dueDates()->createMany($this->dueRows($data['dueDates'], 1));
            AuditEvent::record($user, 'club_subscription.create', $subscription, ['clubId' => (string) $subscription->club_id]);

            return $subscription;
        });

        return $this->successResponse($subscription->load(['member', 'club', 'dueDates'])->toClubSubscriptionDto(), 'Subscription created.', 201);
    }

    public function show(Request $request, string $clubSubscription): JsonResponse
    {
        $user = $request->user();
        $subscription = $this->accessibleQuery($user)->with(['member', 'club', 'dueDates', 'revisions.changedBy'])->find($clubSubscription);
        if (! $subscription) {
            return $this->errorResponse('Subscription not found.', 404);
        }

        return $this->successResponse($subscription->toClubSubscriptionDto());
    }

    public function update(Request $request, string $clubSubscription): JsonResponse
    {
        $user = $request->user();
        $subscription = $this->accessibleQuery($user)->with(['member', 'club', 'dueDates'])->find($clubSubscription);
        if (! $subscription) {
            return $this->errorResponse('Subscription not found.', 404);
        }

        $data = $this->validated($request, true);
        if ($subscription->duration_months_snapshot) {
            $data['endDate'] = CarbonImmutable::parse($data['startDate'])
                ->addMonthsNoOverflow((int) $subscription->duration_months_snapshot)->toDateString();
        }
        DB::transaction(function () use ($subscription, $data, $user) {
            $snapshot = [
                'periodicity' => $subscription->periodicity,
                'durationMonths' => $subscription->duration_months_snapshot,
                'membershipTitle' => $subscription->membership_title_snapshot ?: $subscription->membership?->localizedTitle(),
                'totalPrice' => (float) $subscription->total_price,
                'startDate' => $subscription->start_date->toDateString(),
                'endDate' => $subscription->end_date->toDateString(),
                'schedule' => $subscription->dueDates->where('schedule_version', $subscription->schedule_version)
                    ->map(fn ($due) => ['dueDate' => $due->due_date->toDateString(), 'amount' => (float) $due->amount])->values()->all(),
            ];
            $subscription->revisions()->create([
                'changed_by_user_id' => $user->id,
                'snapshot' => $snapshot,
            ]);
            $newVersion = $subscription->schedule_version + 1;
            $subscription->update([
                'periodicity' => $data['periodicity'],
                'total_price' => $data['totalPrice'],
                'start_date' => $data['startDate'],
                'end_date' => $data['endDate'],
                'schedule_version' => $newVersion,
            ]);
            $subscription->dueDates()->createMany($this->dueRows($data['dueDates'], $newVersion));
            AuditEvent::record($user, 'club_subscription.update', $subscription, [
                'clubId' => (string) $subscription->club_id,
                'scheduleVersion' => $newVersion,
                'previousScheduleVersion' => $newVersion - 1,
            ]);
        });

        return $this->successResponse($subscription->refresh()->load(['member', 'club', 'dueDates', 'revisions.changedBy'])->toClubSubscriptionDto(), 'Subscription updated.');
    }

    public function destroy(Request $request, string $clubSubscription): JsonResponse
    {
        $user = $request->user();
        $subscription = $this->accessibleQuery($user)->find($clubSubscription);
        if (! $subscription) {
            return $this->errorResponse('Subscription not found.', 404);
        }

        return DB::transaction(function () use ($subscription, $user) {
            $locked = $this->accessibleQuery($user)->lockForUpdate()->find($subscription->id);
            if (! $locked) {
                return $this->errorResponse('Subscription not found.', 404);
            }
            if ($locked->payments()->exists() || $locked->revisions()->exists()) {
                return $this->errorResponse('Cet abonnement possède des paiements ou un historique de modifications et ne peut pas être supprimé.', 409);
            }

            AuditEvent::record($user, 'club_subscription.delete', $locked, ['clubId' => (string) $locked->club_id]);
            $locked->dueDates()->delete();
            $locked->delete();

            return $this->successResponse(null, 'Subscription deleted.');
        });
    }

    private function validated(Request $request, bool $updating = false): array
    {
        return $request->validate([
            ...($updating ? [] : ['clubMemberId' => ['required', 'integer', 'exists:club_members,id']]),
            'periodicity' => ['required', Rule::in(ClubSubscription::PERIODICITIES)],
            'totalPrice' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
            'startDate' => ['required', 'date'],
            'endDate' => ['required', 'date', 'after:startDate'],
            'dueDates' => ['required', 'array', 'min:1', 'max:60'],
            'dueDates.*.dueDate' => ['required', 'date'],
            'dueDates.*.amount' => ['required', 'numeric', 'gt:0', 'decimal:0,2'],
        ]);
    }

    private function dueRows(array $dueDates, int $version): array
    {
        return array_map(fn (array $due) => [
            'schedule_version' => $version,
            'due_date' => $due['dueDate'],
            'amount' => $due['amount'],
        ], $dueDates);
    }

    private function accessibleQuery(?User $user): Builder
    {
        abort_unless($this->authorized($user), 403);
        $query = ClubSubscription::query();
        if (! $this->clubs->isAdmin($user)) {
            $club = $this->managerClub($user);
            abort_unless($club, 403);
            $query->where('club_id', $club->id);
        }

        return $query;
    }

    private function managerClub(?User $user): ?Club
    {
        return $this->clubs->managedClub($user);
    }

    private function authorized(?User $user): bool
    {
        return $this->clubs->isAdmin($user) || $this->clubs->isManager($user);
    }

    private function applyStatusFilter(Builder $query, string $status): void
    {
        $today = CarbonImmutable::today();
        $threshold = $today->addDays((int) config('club_subscriptions.expiring_soon_days', 30));

        match ($status) {
            'UPCOMING' => $query->whereDate('start_date', '>', $today->toDateString()),
            'EXPIRED' => $query->whereDate('end_date', '<', $today->toDateString()),
            'EXPIRING_SOON' => $query->whereDate('start_date', '<=', $today->toDateString())
                ->whereDate('end_date', '>=', $today->toDateString())->whereDate('end_date', '<=', $threshold->toDateString()),
            'ACTIVE' => $query->whereDate('start_date', '<=', $today->toDateString())->whereDate('end_date', '>', $threshold->toDateString()),
            default => null,
        };
    }
}
