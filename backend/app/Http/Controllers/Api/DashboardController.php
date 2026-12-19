<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\ClubSubscriptionPayment;
use App\Models\AuditEvent;
use App\Models\MembershipRequest;
use App\Models\ProductOrder;
use App\Models\Reservation;
use App\Models\TimeSlot;
use App\Models\Tournament;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    private const ACTIVE_RESERVATION_STATUSES = ['PENDING', 'CONFIRMED', 'ACCEPTED'];

    public function adminDashboard(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user || ! $this->hasRole($user, 'ADMIN')) {
            return $this->errorResponse('Forbidden', 403);
        }

        $now = now();
        $currentStart = $now->copy()->subDays(30);
        $previousStart = $now->copy()->subDays(60);
        $roles = User::query()->selectRaw("CASE WHEN role = 'PLAYER' THEN 'PLAYER' WHEN role = 'MANAGER' THEN 'MANAGER'
            WHEN role = 'INFLUENCER' THEN 'INFLUENCER' ELSE 'OTHER' END AS role_bucket, COUNT(*) AS total")
            ->selectRaw('SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS new_users', [$now->copy()->startOfMonth()])
            ->groupBy('role_bucket');
        $months = collect(range(5, 0))->map(fn ($offset) => $now->copy()->subMonths($offset)->endOfMonth());
        foreach ($months as $index => $end) {
            $roles->selectRaw("SUM(CASE WHEN created_at <= ? THEN 1 ELSE 0 END) AS month_{$index}", [$end]);
        }
        $users = $roles->get()->keyBy('role_bucket');
        $clubs = Club::all(['id', 'name', 'name_en', 'status']);
        $reservationCounts = Reservation::query()->selectRaw(
            'SUM(CASE WHEN created_at >= ? THEN 1 ELSE 0 END) AS recent,
            SUM(CASE WHEN created_at BETWEEN ? AND ? THEN 1 ELSE 0 END) AS previous,
            SUM(CASE WHEN status = ? THEN 1 ELSE 0 END) AS pending',
            [$currentStart, $previousStart, $currentStart, 'PENDING'],
        )->first();
        $reservationsLast30Days = (int) $reservationCounts->recent;
        $reservationsPrevious30Days = (int) $reservationCounts->previous;
        $pendingRequests = MembershipRequest::where('status', 'PENDING')->count();
        $activeTournaments = $this->activeTournaments()->count();

        [$revenueLast30Days, $revenuePrevious30Days] = $this->revenueWindows($currentStart, $previousStart);

        // Cumulative user growth for the last 6 months, based on real sign-ups.
        $usersGrowth = [];
        foreach ($months as $index => $endOfMonth) {
            $column = "month_{$index}";
            $usersGrowth[] = [
                'month' => $endOfMonth->format('Y-m'),
                'players' => (int) ($users['PLAYER']?->{$column} ?? 0),
                'managers' => (int) ($users['MANAGER']?->{$column} ?? 0),
                'influencers' => (int) ($users['INFLUENCER']?->{$column} ?? 0),
            ];
        }

        // Real reservation volume per day for the last 7 days.
        $days = Reservation::whereBetween('reservation_date', [$now->copy()->subDays(6)->toDateString(), $now->toDateString()])
            ->selectRaw('reservation_date, COUNT(*) AS total')->groupBy('reservation_date')->pluck('total', 'reservation_date');
        $reservationsTrend = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = $now->copy()->subDays($i)->toDateString();
            $reservationsTrend[] = [
                'date' => $day,
                'count' => (int) ($days[$day] ?? 0),
            ];
        }

        $clubTotals = Reservation::join('golf_courses', 'golf_courses.id', '=', 'reservations.golf_course_id')
            ->selectRaw('golf_courses.club_id, COUNT(*) AS total')->groupBy('golf_courses.club_id')->pluck('total', 'golf_courses.club_id');
        $topClubs = $clubs
            ->map(fn (Club $club) => [
                'name' => $club->localizedName(),
                'count' => (int) ($clubTotals[$club->id] ?? 0),
            ])
            ->sortByDesc('count')
            ->take(5)
            ->values()
            ->all();

        $recentReservations = Reservation::with(['user', 'golfCourse.club', 'timeSlot'])
            ->latest()
            ->take(8)
            ->get()
            ->map(fn (Reservation $reservation) => $this->reservationSummary($reservation))
            ->values()
            ->all();

        $pendingReservationRequests = Reservation::with(['user', 'golfCourse.club', 'timeSlot'])
            ->where('status', 'PENDING')
            ->latest()
            ->take(20)
            ->get()
            ->map(fn (Reservation $reservation) => $this->reservationSummary($reservation))
            ->values()
            ->all();

        $data = [
            'kpis' => [
                'totalUsers' => (int) $users->sum('total'),
                'totalPlayers' => (int) ($users['PLAYER']?->total ?? 0),
                'totalManagers' => (int) ($users['MANAGER']?->total ?? 0),
                'totalInfluencers' => (int) ($users['INFLUENCER']?->total ?? 0),
                'totalClubs' => $clubs->count(),
                'activeClubs' => $clubs->where('status', 'ACTIVE')->count(),
                'reservationsLast30Days' => $reservationsLast30Days,
                'reservationsTrendPct' => $this->trendPct($reservationsLast30Days, $reservationsPrevious30Days),
                'pendingReservations' => (int) $reservationCounts->pending,
                'pendingMembershipRequests' => $pendingRequests,
                'activeTournaments' => $activeTournaments,
                'revenueLast30Days' => round($revenueLast30Days, 2),
                'revenueTrendPct' => $this->trendPct($revenueLast30Days, $revenuePrevious30Days),
                'newUsersThisMonth' => (int) $users->sum('new_users'),
            ],
            'usersGrowth' => $usersGrowth,
            'reservationsTrend' => $reservationsTrend,
            'activityHeatmap' => $reservationsTrend,
            'topClubs' => $topClubs,
            'recentReservations' => $recentReservations,
            'pendingReservationRequests' => $pendingReservationRequests,
        ];

        return $this->successResponse($data);
    }

    public function adminDetails(Request $request): JsonResponse
    {
        if (! $request->user() || ! $this->hasRole($request->user(), 'ADMIN')) {
            return $this->errorResponse('Forbidden', 403);
        }

        $filters = $request->validate([
            'view' => 'required|in:reservations,pending-reservations,pending-memberships,active-tournaments',
            'page' => 'sometimes|integer|min:1|max:100000',
        ]);
        $view = $filters['view'];
        $query = match ($view) {
            'pending-memberships' => MembershipRequest::with(['user', 'membership.club'])->where('status', 'PENDING')->latest(),
            'active-tournaments' => $this->activeTournaments()->with(['club', 'golfCourse'])->orderBy('date'),
            'pending-reservations' => Reservation::with(['user', 'golfCourse.club', 'timeSlot'])->where('status', 'PENDING')->latest(),
            'reservations' => Reservation::with(['user', 'golfCourse.club', 'timeSlot'])->where('created_at', '>=', now()->subDays(30))->latest(),
        };

        $page = $query->orderByDesc('id')->simplePaginate(20, ['*'], 'page', $filters['page'] ?? 1);
        $items = $page->getCollection()->map(fn ($row) => match ($view) {
            'pending-memberships' => $row->toRequestDto(),
            'active-tournaments' => [
                'id' => (string) $row->id, 'name' => $row->name, 'date' => $row->date?->toISOString(),
                'status' => $row->status, 'location' => $row->location,
                'club' => $row->club?->localizedName(), 'course' => $row->golfCourse?->name ?? $row->course_name,
                'managedCompetition' => $row->competition_format !== null,
            ],
            default => $this->reservationSummary($row) + ['createdAt' => $row->created_at?->toISOString()],
        });

        return $this->successResponse(['view' => $view, 'items' => $items, 'last' => ! $page->hasMorePages()]);
    }

    private function activeTournaments(): \Illuminate\Database\Eloquent\Builder
    {
        return Tournament::whereIn('status', [
            Tournament::STATUS_INSCRIPTIONS_OUVERTES,
            Tournament::STATUS_INSCRIPTIONS_FERMEES,
            Tournament::STATUS_AVANT_TOURNOI,
            Tournament::STATUS_EN_DIRECT,
        ]);
    }

    private function reservationSummary(Reservation $reservation): array
    {
        $user = $reservation->user;
        $course = $reservation->golfCourse;
        $slot = $reservation->timeSlot;

        return [
            'id' => (string) $reservation->id,
            'playerName' => $user
                ? ($user->first_name ? "{$user->first_name} {$user->last_name}" : $user->name)
                : 'Joueur',
            'clubName' => $course?->club?->name ?? '',
            'courseName' => $course?->name ?? '',
            'reservationDate' => $reservation->reservation_date?->format('Y-m-d')
                ?? $slot?->start_time?->format('Y-m-d')
                ?? '',
            'time' => $slot ? $slot->start_time->format('H:i') : '',
            'numberOfPlayers' => (int) $reservation->number_of_players,
            'status' => $reservation->status,
        ];
    }

    public function managerDashboard(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user || ! ($this->hasRole($user, 'MANAGER') || $this->hasRole($user, 'ADMIN'))) {
            return $this->errorResponse('Forbidden', 403);
        }

        // Admins keep the historical global dashboard path: without an assigned
        // club they receive the empty workspace rather than an error. Managers
        // are always pinned to their own club by the shared scope service.
        $club = $this->clubs->isAdmin($user)
            ? $user->managedClub
            : $this->clubs->requireManagerOrAdmin($user);
        $courseIds = $club ? $club->golfCourses()->pluck('id') : collect();

        $clubIdentity = $club ? [
            'id' => (string) $club->id,
            'name' => $club->localizedName(),
            'logoURL' => $club->logo_url ?? '/teepal-logo.png',
            'city' => $club->city ?? '',
        ] : null;

        $todayDate = today()->toDateString();
        $memberCount = $club ? ClubMember::where('club_id', $club->id)->count() : 0;
        $activeSubscriptions = $club ? ClubSubscription::where('club_id', $club->id)
            ->whereDate('start_date', '<=', $todayDate)->whereDate('end_date', '>=', $todayDate)->count() : 0;
        $expiredSubscriptions = $club ? ClubSubscription::where('club_id', $club->id)->whereDate('end_date', '<', $todayDate)->count() : 0;
        $paidTotal = $club ? (float) ClubSubscriptionPayment::where('club_id', $club->id)->where('status', 'PAID')->sum('amount') : 0.0;
        $pendingPayments = $club ? ClubSubscriptionPayment::where('club_id', $club->id)->where('status', 'PENDING')->count() : 0;
        $pendingTotal = $club ? (float) ClubSubscriptionPayment::where('club_id', $club->id)->where('status', 'PENDING')->sum('amount') : 0.0;
        $clubTournamentCount = $club ? Tournament::legacy()->where('club_id', $club->id)->count() : 0;
        $recentActivity = $club ? AuditEvent::query()
            ->where(function ($query) use ($club) {
                $query->where(fn ($q) => $q->where('subject_type', 'club_members')->whereIn('subject_id', DB::table('club_members')->selectRaw('CAST(id AS CHAR)')->where('club_id', $club->id)))
                    ->orWhere(fn ($q) => $q->where('subject_type', 'club_subscriptions')->whereIn('subject_id', DB::table('club_subscriptions')->selectRaw('CAST(id AS CHAR)')->where('club_id', $club->id)))
                    ->orWhere(fn ($q) => $q->where('subject_type', 'club_subscription_payments')->whereIn('subject_id', DB::table('club_subscription_payments')->selectRaw('CAST(id AS CHAR)')->where('club_id', $club->id)))
                    ->orWhere(fn ($q) => $q->where('subject_type', 'tournaments')->whereIn('subject_id', Tournament::legacy()->selectRaw('CAST(id AS CHAR)')->where('club_id', $club->id)));
            })->latest()->limit(8)->get(['id', 'action', 'created_at'])
            ->map(fn (AuditEvent $event) => ['id' => (string) $event->id, 'action' => $event->action, 'createdAt' => $event->created_at?->toISOString()])->values()->all() : [];

        if (! $club || $courseIds->isEmpty()) {
            return $this->successResponse([
                'club' => $clubIdentity,
                'kpis' => [
                    'todayReservations' => 0,
                    'pendingRequests' => 0,
                    'members' => 0,
                    'todayRevenue' => 0,
                    'totalMembers' => $memberCount,
                    'activeSubscriptions' => $activeSubscriptions,
                    'expiredSubscriptions' => $expiredSubscriptions,
                    'paidTotal' => $paidTotal,
                    'pendingPayments' => $pendingPayments,
                    'pendingPaymentTotal' => $pendingTotal,
                    'tournaments' => $clubTournamentCount,
                ],
                'utilization' => [],
                'reservationsByStatus' => [],
                'revenue' => [],
                'recentActivity' => $recentActivity,
            ]);
        }

        $today = today();
        $todayReservations = Reservation::whereIn('golf_course_id', $courseIds)
            ->where('reservation_date', $today->toDateString())
            ->count();

        $membershipCounts = MembershipRequest::whereHas('membership', fn ($m) => $m->where('club_id', $club->id))
            ->whereIn('status', ['PENDING', 'ACCEPTED'])
            ->selectRaw('status, COUNT(*) as count')
            ->groupBy('status')
            ->pluck('count', 'status');

        $slots = TimeSlot::published()->with([
            'reservations' => fn ($query) => $query->whereIn('status', self::ACTIVE_RESERVATION_STATUSES)->with('golfCourse'),
        ])->whereIn('golf_course_id', $courseIds)
            ->where('start_time', '>=', $today->copy()->subDays(6))
            ->where('start_time', '<', $today->copy()->addDay())
            ->get()->groupBy(fn (TimeSlot $slot) => $slot->start_time->toDateString());

        $utilization = [];
        $revenue = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = $today->copy()->subDays($i)->toDateString();
            $capacity = $booked = 0;
            $dailyRevenue = 0.0;
            foreach ($slots[$day] ?? [] as $slot) {
                $capacity += $slot->max_players;
                foreach ($slot->reservations as $reservation) {
                    $booked += $reservation->number_of_players;
                    if (in_array($reservation->status, ['ACCEPTED', 'CONFIRMED'], true)) {
                        $dailyRevenue += ($reservation->golfCourse?->priceForDate($reservation->reservation_date ?? $slot->start_time) ?? 0)
                            * $reservation->number_of_players;
                    }
                }
            }

            $utilization[] = [
                'date' => $day,
                'rate' => $capacity > 0 ? (int) round(($booked / $capacity) * 100) : 0,
            ];
            $revenue[] = [
                'date' => $day,
                'revenue' => $dailyRevenue,
            ];
        }

        $statusCounts = Reservation::whereIn('golf_course_id', $courseIds)
            ->selectRaw('status, COUNT(*) as count')
            ->groupBy('status')
            ->pluck('count', 'status');

        $reservationsByStatus = collect(['ACCEPTED', 'PENDING', 'REJECTED'])
            ->map(fn (string $status) => [
                'status' => $status,
                'count' => (int) ($statusCounts[$status] ?? 0),
            ])
            ->values()
            ->all();

        return $this->successResponse([
            'club' => $clubIdentity,
            'kpis' => [
                'todayReservations' => $todayReservations,
                'pendingRequests' => (int) ($membershipCounts['PENDING'] ?? 0),
                'members' => (int) ($membershipCounts['ACCEPTED'] ?? 0),
                'todayRevenue' => round($revenue[6]['revenue'], 2),
                'totalMembers' => $memberCount,
                'activeSubscriptions' => $activeSubscriptions,
                'expiredSubscriptions' => $expiredSubscriptions,
                'paidTotal' => $paidTotal,
                'pendingPayments' => $pendingPayments,
                'pendingPaymentTotal' => $pendingTotal,
                'tournaments' => $clubTournamentCount,
            ],
            'utilization' => $utilization,
            'reservationsByStatus' => $reservationsByStatus,
            'revenue' => $revenue,
            'recentActivity' => $recentActivity,
        ]);
    }

    public function playerDashboard(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        if (! $this->hasRole($user, 'PLAYER')) {
            return $this->errorResponse('Forbidden', 403);
        }

        [$next, $recentBookings, $totalReservations, $upcomingCount] = $this->playerBookingSummary($user);

        $nextReservationData = null;
        if ($next) {
            $course = $next->golfCourse;
            $club = $course?->club;
            $slot = $next->timeSlot;

            $nextReservationData = [
                'reservationId' => (string) $next->id,
                'clubName' => $club ? $club->localizedName() : '',
                'clubLogoURL' => $club?->logo_url ?? '/teepal-logo.png',
                'courseName' => $course?->name ?? '',
                'courseImage' => $course?->image,
                'holeCount' => (int) ($course?->number_of_holes ?? 0),
                'date' => $this->reservationDateTime($next)?->format('Y-m-d') ?? '',
                'time' => $slot ? $slot->start_time->format('H:i') : '',
                'players' => (int) $next->number_of_players,
                'status' => $next->status,
            ];
        }

        $recent = $recentBookings->map(function (Reservation $reservation) {
            return [
                'id' => (string) $reservation->id,
                'clubName' => $reservation->golfCourse?->club?->localizedName() ?? '',
                'date' => $this->reservationDateTime($reservation)?->format('Y-m-d') ?? '',
                'time' => $reservation->timeSlot ? $reservation->timeSlot->start_time->format('H:i') : '',
                'status' => $reservation->status,
            ];
        })->values()->all();

        $myClubs = MembershipRequest::with(['membership.club'])
            ->where('user_id', $user->id)
            ->where('status', 'ACCEPTED')
            ->get()
            ->map(function (MembershipRequest $request) {
                $membership = $request->membership;
                $club = $membership?->club;

                if (! $membership || ! $club) {
                    return null;
                }

                return [
                    'clubId' => (string) $club->id,
                    'clubName' => $club->localizedName(),
                    'clubCity' => $club->city ?? '',
                    'clubLogoURL' => $club->logo_url ?? '/teepal-logo.png',
                    'membershipTitle' => $membership->localizedTitle(),
                ];
            })
            ->filter()
            ->unique('clubId')
            ->values()
            ->all();

        $data = [
            'kpis' => [
                'nextTeeTime' => $nextReservationData['time'] ?? null,
                'totalReservations' => $totalReservations,
                'clubsCount' => count($myClubs),
                'upcomingCount' => $upcomingCount,
            ],
            'nextReservation' => $nextReservationData,
            'recentReservations' => $recent,
            'myClubs' => $myClubs,
        ];

        return $this->successResponse($data);
    }

    private function playerBookingSummary(User $user): array
    {
        $relations = ['golfCourse.club', 'timeSlot'];
        $columns = ['reservations.id', 'reservations.golf_course_id', 'reservations.time_slot_id',
            'reservations.status', 'reservations.reservation_date', 'reservations.created_at', 'reservations.number_of_players'];
        $bookings = Reservation::where('reservations.user_id', $user->id);
        $sample = (clone $bookings)->orderBy('id')->limit(7)->get($columns);
        $today = today();
        if ($sample->count() < 7) {
            $sample->load($relations);
            $upcoming = $sample->filter(function (Reservation $booking) use ($today) {
                $date = $this->reservationDateTime($booking);

                return $date !== null && $date->gte($today)
                    && in_array($booking->status, self::ACTIVE_RESERVATION_STATUSES, true);
            })->sortBy(fn (Reservation $booking) => $this->reservationDateTime($booking)->timestamp);
            $recent = $sample->sortByDesc(fn (Reservation $booking) => $this->reservationDateTime($booking)?->timestamp
                ?? $booking->created_at?->timestamp ?? 0)->take(5);

            return [$upcoming->first(), $recent, $sample->count(), $upcoming->count()];
        }

        // Keep PHP hydration bounded when the history exceeds the number of dashboard rows.
        $bookings->leftJoin('time_slots', 'time_slots.id', '=', 'reservations.time_slot_id');
        $playDate = 'COALESCE(reservations.reservation_date, DATE(time_slots.start_time))';
        $slotMinute = $bookings->getConnection()->getDriverName() === 'sqlite'
            ? "(SUBSTR(time_slots.start_time, 12, 5) || ':00')"
            : "CONCAT(SUBSTR(time_slots.start_time, 12, 5), ':00')";
        $playTime = "CASE WHEN time_slots.start_time IS NOT NULL THEN
            CASE WHEN reservations.reservation_date IS NULL THEN SUBSTR(time_slots.start_time, 12, 8)
                 ELSE {$slotMinute} END
            WHEN reservations.reservation_date IS NOT NULL THEN '00:00:00' ELSE SUBSTR(reservations.created_at, 12, 8) END";
        $upcoming = "reservations.status IN (?, ?, ?) AND {$playDate} >= ?";
        $bindings = [...self::ACTIVE_RESERVATION_STATUSES, $today->toDateString()];
        $ranked = $bookings->select($columns)->selectRaw(
            "COUNT(*) OVER () AS total_reservations,
            SUM(CASE WHEN {$upcoming} THEN 1 ELSE 0 END) OVER () AS upcoming_count,
            ROW_NUMBER() OVER (
                ORDER BY COALESCE({$playDate}, DATE(reservations.created_at), '1970-01-01') DESC, {$playTime} DESC, reservations.id
            ) AS recent_rank,
            ROW_NUMBER() OVER (
                ORDER BY CASE WHEN {$upcoming} THEN 0 ELSE 1 END, {$playDate}, {$playTime}, reservations.id
            ) AS upcoming_rank",
            [...$bindings, ...$bindings],
        );
        $displayed = Reservation::with($relations)->fromSub($ranked, 'reservations')
            ->where(fn ($query) => $query->where('recent_rank', '<=', 5)
                ->orWhere(fn ($upcoming) => $upcoming->where('upcoming_count', '>', 0)->where('upcoming_rank', 1)))
            ->orderBy('recent_rank')->get();
        $counts = $displayed->first();
        $upcomingCount = (int) ($counts?->upcoming_count ?? 0);
        $next = $upcomingCount > 0 ? $displayed->firstWhere('upcoming_rank', 1) : null;

        return [$next, $displayed->where('recent_rank', '<=', 5), (int) ($counts?->total_reservations ?? 0), $upcomingCount];
    }

    /**
     * Combine the reservation date with the slot start time so "next" and
     * "recent" ordering follow the actual tee time instead of the record id.
     */
    private function reservationDateTime(Reservation $reservation): ?Carbon
    {
        $date = $reservation->reservation_date?->copy();
        $slotStart = $reservation->timeSlot?->start_time?->copy();

        if ($date && $slotStart) {
            return $date->setTime($slotStart->hour, $slotStart->minute, 0);
        }

        return $date ?? $slotStart;
    }

    /**
     * Paid shop orders + paid membership subscriptions for the last 30 days
     * and the 30 days before that.
     *
     * @return array{0: float, 1: float}
     */
    private function revenueWindows(Carbon $currentStart, Carbon $previousStart): array
    {
        $orders = ProductOrder::where('payment_status', 'PAID')->where('paid_at', '>=', $previousStart)
            ->selectRaw('SUM(CASE WHEN paid_at >= ? THEN total_price ELSE 0 END) AS current_total,
                SUM(CASE WHEN paid_at <= ? THEN total_price ELSE 0 END) AS previous_total', [$currentStart, $currentStart])->first();
        $members = MembershipRequest::leftJoin('memberships', 'memberships.id', '=', 'membership_requests.membership_id')
            ->where('membership_requests.payment_status', 'PAID')->where('membership_requests.paid_at', '>=', $previousStart)
            ->selectRaw('SUM(CASE WHEN membership_requests.paid_at >= ? THEN memberships.price ELSE 0 END) AS current_total,
                SUM(CASE WHEN membership_requests.paid_at <= ? THEN memberships.price ELSE 0 END) AS previous_total', [$currentStart, $currentStart])->first();

        return [
            (float) $orders->current_total + (float) $members->current_total,
            (float) $orders->previous_total + (float) $members->previous_total,
        ];
    }

    private function trendPct(float|int $current, float|int $previous): int
    {
        if ($previous <= 0) {
            return $current > 0 ? 100 : 0;
        }

        return (int) round((($current - $previous) / $previous) * 100);
    }

    private function hasRole(User $user, string $role): bool
    {
        return $user->normalizedRole() === $role;
    }
}
