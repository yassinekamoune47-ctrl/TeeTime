<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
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

        return $this->successResponse($paginator->getCollection()
            ->map(fn (ClubSubscription $subscription) => $subscription->toClubSubscriptionDto(false))->all(), extra: [
                'pagination' => [
                    'currentPage' => $paginator->currentPage(),
                    'perPage' => $paginator->perPage(),
                    'total' => $paginator->total(),
                    'lastPage' => $paginator->lastPage(),
                ],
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

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $managerClub = $this->managerClub($user);
        if (! $this->authorized($user) || (! $this->clubs->isAdmin($user) && ! $managerClub)) {
            return $this->errorResponse('Access denied.', 403);
        }

        $data = $this->validated($request);
        $member = ClubMember::with('club')->findOrFail($data['clubMemberId']);
        if (! $this->clubs->isAdmin($user) && (int) $member->club_id !== (int) $managerClub->id) {
            return $this->errorResponse('Member not found.', 404);
        }

        $subscription = DB::transaction(function () use ($data, $member, $user) {
            $subscription = ClubSubscription::create([
                'club_member_id' => $member->id,
                'club_id' => $member->club_id,
                'periodicity' => $data['periodicity'],
                'total_price' => $data['totalPrice'],
                'start_date' => $data['startDate'],
                'end_date' => $data['endDate'],
                'schedule_version' => 1,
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
        DB::transaction(function () use ($subscription, $data, $user) {
            $snapshot = [
                'periodicity' => $subscription->periodicity,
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
