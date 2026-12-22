<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Club;
use App\Models\Membership;
use App\Models\MembershipRequest;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class MembershipController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    /**
     * Memberships whose price differs from the requested target by more than
     * this ratio are considered too far and excluded from price searches.
     */
    private const PRICE_MATCH_RATIO = 0.30;

    public function show(Membership $membership): JsonResponse
    {
        abort_unless($membership->status === 'ACTIVE', 404);
        return $this->successResponse($membership->load('club')->toMembershipDto());
    }

    public function searchAll(Request $request): JsonResponse
    {
        $query = Membership::with('club')->where('status', 'ACTIVE');
        if ($request->boolean('formulasOnly')) {
            $query->whereBetween('duration_months', [Membership::DURATION_MIN, Membership::DURATION_MAX]);
        }

        if ($request->filled('title')) {
            $title = $request->input('title');
            $query->where(function ($q) use ($title) {
                $q->where('title', 'like', "%{$title}%")
                    ->orWhere('title_en', 'like', "%{$title}%");
            });
        }
        $targetPrice = $request->filled('price') ? (float) $request->input('price') : null;
        $hasPriceTarget = $targetPrice !== null && $targetPrice > 0;

        if ($hasPriceTarget) {
            $margin = $targetPrice * self::PRICE_MATCH_RATIO;

            $query
                ->whereBetween('price', [$targetPrice - $margin, $targetPrice + $margin])
                ->orderByRaw('ABS(price - ?)', [$targetPrice])
                ->orderBy('price')
                ->orderBy('id');
        }
        if ($request->filled('clubName')) {
            $name = $request->input('clubName');
            $query->whereHas('club', function ($c) use ($name) {
                $c->where('name', 'like', "%{$name}%")
                    ->orWhere('name_en', 'like', "%{$name}%");
            });
        }

        $page = (int) $request->input('page', 0);
        $size = (int) $request->input('size', 10);

        $memberships = $query->skip($page * $size)->take($size)->get();

        $dtos = $memberships->map(fn($m) => $m->toMembershipDto())->values()->all();

        return $this->successResponse($dtos, 'Memberships retrieved', 200, [
            'length' => count($dtos),
        ]);
    }

    public function getMyMemberships(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->clubs->managedClub($user);

        if (! $club) {
            return $this->successResponse([], 'No club found');
        }

        $query = Membership::where('club_id', $club->id);

        if ($request->filled('title')) {
            $query->where('title', 'like', '%' . $request->input('title') . '%');
        }
        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        $page = (int) $request->input('page', 0);
        $size = (int) $request->input('size', 10);

        $memberships = $query->skip($page * $size)->take($size)->get();
        $dtos = $memberships->map(fn($m) => $m->toMembershipDto())->values()->all();

        return $this->successResponse($dtos, 'Club memberships retrieved');
    }

    public function searchPlayerClubs(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $acceptedRequests = MembershipRequest::with(['membership.club.golfCourses'])
            ->where('user_id', $user->id)
            ->where('status', 'ACCEPTED')
            ->get();

        $isEnglish = app()->getLocale() === 'en';

        $dtos = $acceptedRequests->map(function (MembershipRequest $req) use ($isEnglish) {
            $membership = $req->membership;
            $club = $membership?->club;

            if (! $membership || ! $club) {
                return null;
            }

            return [
                'clubId' => (string) $club->id,
                'clubName' => $club->localizedName(),
                'clubLogoURL' => $club->logo_url ?? '/teepal-logo.png',
                'clubCity' => $club->city ?? '',
                'clubAddress' => $club->address ?? '',
                'membershipId' => (string) $membership->id,
                'membershipTitle' => $membership->localizedTitle(),
                'membershipDescription' => $isEnglish && $membership->description_en
                    ? $membership->description_en
                    : ($membership->description ?? ''),
                'membershipStartDate' => $req->start_date?->format('Y-m-d') ?? '',
                'membershipEndDate' => $req->end_date?->format('Y-m-d') ?? '',
                'coursesCount' => $club->golfCourses->count(),
            ];
        })->filter()->values()->all();

        return $this->successResponse($dtos, 'Player clubs retrieved');
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $managedClub = $this->clubs->managedClub($user);
        abort_unless($managedClub !== null, 403);
        if ($request->exists('clubId')) return $this->errorResponse('Access denied.', 403);
        $clubId = (int) $managedClub->id;

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'title_en' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'description_en' => 'nullable|string',
            'price' => 'required|numeric|min:0',
            'durationMonths' => ['required', 'integer', 'min:'.Membership::DURATION_MIN, 'max:'.Membership::DURATION_MAX, Rule::unique('memberships', 'duration_months')->where('club_id', $clubId)],
            'benefits' => 'nullable|array',
            'benefits_en' => 'nullable|array',
        ]);

        $membership = Membership::create([
            'club_id' => $clubId,
            'title' => $validated['title'],
            'title_en' => $validated['title_en'] ?? null,
            'description' => $validated['description'] ?? '',
            'description_en' => $validated['description_en'] ?? null,
            'price' => $validated['price'],
            'duration_months' => $validated['durationMonths'],
            'status' => 'ACTIVE',
            'benefits' => $validated['benefits'] ?? [],
            'benefits_en' => $validated['benefits_en'] ?? [],
        ]);

        return $this->successResponse($membership->toMembershipDto(), 'Membership plan created', 201);
    }

    public function update(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($request->exists('clubId')) return $this->errorResponse('Access denied.', 403);
        $id = $request->input('id');
        $membership = Membership::findOrFail($id);

        if (! $this->canManageCatalogClub($user, (int) $membership->club_id)) {
            return $this->errorResponse('Unauthorized', 403);
        }

        $validated = $request->validate([
            'title' => 'sometimes|required|string|max:255',
            'title_en' => 'sometimes|nullable|string|max:255',
            'description' => 'nullable|string',
            'description_en' => 'sometimes|nullable|string',
            'price' => 'sometimes|required|numeric|min:0',
            'durationMonths' => ['sometimes', 'required', 'integer', 'min:'.Membership::DURATION_MIN, 'max:'.Membership::DURATION_MAX, Rule::unique('memberships', 'duration_months')->where('club_id', $membership->club_id)->ignore($membership->id)],
            'status' => ['sometimes', 'required', 'in:ACTIVE,SUSPENDED'],
            'benefits' => 'nullable|array',
            'benefits_en' => 'sometimes|nullable|array',
        ]);
        if (array_key_exists('durationMonths', $validated)) $validated['duration_months'] = $validated['durationMonths'];
        unset($validated['durationMonths']);
        $membership->update($validated);

        return $this->successResponse($membership->toMembershipDto(), 'Membership plan updated');
    }

    // ─── Requests ───

    public function adminOffers(Request $request): JsonResponse
    {
        abort_unless($this->isAdmin($request->user()) && $request->user()->status === 'ACTIVE', 403);
        $request->validate(['page' => 'sometimes|integer|min:1|max:10000']);

        return $this->successResponse(Membership::with('club')->orderBy('club_id')->orderBy('duration_months')->orderBy('id')->paginate(100)
            ->through(fn (Membership $membership) => $membership->toMembershipDto()), extra: [
                'clubs' => Club::orderBy('name')->get()->map(fn (Club $club) => ['id' => (string) $club->id, 'name' => $club->localizedName()])->values()->all(),
            ]);
    }

    public function catalog(Request $request): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $this->clubs->isAdmin($user);
        $managedClub = $isAdmin ? null : $this->clubs->managedClub($user);
        abort_unless($isAdmin || $managedClub, 403);

        $offers = Membership::with('club')
            ->when($managedClub, fn ($query) => $query->where('club_id', $managedClub->id))
            ->orderBy('club_id')->orderBy('duration_months')->get()
            ->map(fn (Membership $membership) => $membership->toMembershipDto())->values();

        return $this->successResponse($offers->all(), extra: [
            'clubs' => $isAdmin
                ? Club::orderBy('name')->get()->map(fn (Club $club) => ['id' => (string) $club->id, 'name' => $club->localizedName()])->values()->all()
                : [['id' => (string) $managedClub->id, 'name' => $managedClub->localizedName()]],
        ]);
    }

    public function destroy(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        $membership = Membership::findOrFail($id);
        abort_unless($this->canManageCatalogClub($user, (int) $membership->club_id), 403);

        DB::transaction(function () use ($id) {
            $membership = Membership::whereKey($id)->lockForUpdate()->firstOrFail();
            if ($membership->requests()->exists()) {
                abort(409, 'Cette offre est liée à des demandes d’adhésion. Sa suppression est bloquée.');
            }
            $membership->delete();
        }, 3);

        return $this->successResponse(null, 'Offre d’adhésion supprimée.');
    }

    public function searchRequests(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $query = MembershipRequest::with(['user', 'membership.club'])->latest();

        if (! $this->clubs->isAdmin($user)) {
            $club = $this->clubs->managedClub($user);

            if (! $club) {
                return $this->successResponse([], 'No club assigned to this account');
            }

            $query->whereHas('membership', fn($m) => $m->where('club_id', $club->id));
        }

        if ($request->filled('status')) {
            $query->where('status', $request->input('status'));
        }

        $page = (int) $request->input('page', 0);
        $size = (int) $request->input('size', 10);

        $requests = $query->skip($page * $size)->take($size)->get();
        $dtos = $requests->map(fn($r) => $r->toRequestDto())->values()->all();

        return $this->successResponse($dtos, 'Membership requests retrieved');
    }

    public function searchMembers(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $query = MembershipRequest::with(['user', 'membership.club'])
            ->where('status', 'ACCEPTED')
            ->latest();

        if (! $this->clubs->isAdmin($user)) {
            $club = $this->clubs->managedClub($user);

            if (! $club) {
                return $this->successResponse([], 'No club assigned to this account');
            }

            $query->whereHas('membership', fn($m) => $m->where('club_id', $club->id));
        }

        $page = (int) $request->input('page', 0);
        $size = (int) $request->input('size', 10);

        $requests = $query->skip($page * $size)->take($size)->get();
        $dtos = $requests->map(fn($r) => $r->toRequestDto())->values()->all();

        return $this->successResponse($dtos, 'Club members retrieved');
    }

    public function requestMembership(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $validated = $request->validate(['membershipId' => ['required', 'integer', 'exists:memberships,id']]);
        $req = DB::transaction(function () use ($user, $validated) {
            User::whereKey($user->id)->lockForUpdate()->firstOrFail();
            $membership = Membership::whereKey($validated['membershipId'])->lockForUpdate()->firstOrFail();
            abort_unless($membership->status === 'ACTIVE' && Membership::isValidDuration((int) $membership->duration_months), 422, 'Cette formule n’est pas disponible.');

            $duplicate = MembershipRequest::where('user_id', $user->id)
                ->where('membership_id', $membership->id)
                ->where(fn ($query) => $query->where('status', 'PENDING')
                    ->orWhere(fn ($active) => $active->where('status', 'ACCEPTED')->whereDate('end_date', '>=', today())))
                ->exists();
            abort_if($duplicate, 409, 'Une demande ou un abonnement actif existe déjà pour ce club.');

            return MembershipRequest::create([
                'user_id' => $user->id,
                'membership_id' => $membership->id,
                'price_snapshot' => $membership->price,
                'duration_months' => $membership->duration_months,
                'status' => 'PENDING',
                'payment_status' => 'UNPAID',
            ]);
        }, 3);

        return $this->successResponse($req->load('membership.club')->toRequestDto(), 'Demande d’abonnement enregistrée. Le paiement et la validation restent en attente.', 201);
    }

    public function markRequestPaid(Request $request): JsonResponse
    {
        abort_unless($this->isAdmin($request->user()) && $request->user()->status === 'ACTIVE', 403);
        $data = $request->validate(['requestId' => ['required', 'integer', 'exists:membership_requests,id']]);
        $req = DB::transaction(function () use ($data) {
            $request = MembershipRequest::whereKey($data['requestId'])->lockForUpdate()->firstOrFail();
            abort_if($request->status !== 'PENDING', 409, 'Seules les demandes en attente peuvent être payées.');
            $request->update(['payment_status' => 'PAID', 'paid_at' => now()]);
            return $request;
        }, 3);

        return $this->successResponse($req->load(['user', 'membership.club'])->toRequestDto(), 'Paiement confirmé.');
    }

    public function acceptRequest(Request $request): JsonResponse
    {
        return $this->updateRequestStatus($request, 'ACCEPTED');
    }

    public function rejectRequest(Request $request): JsonResponse
    {
        return $this->updateRequestStatus($request, 'REJECTED');
    }

    private function updateRequestStatus(Request $request, string $status): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $requestId = $request->input('requestId') ?? $request->query('requestId');

        if (! $requestId) {
            return $this->errorResponse('The requestId field is required', 422);
        }

        $req = DB::transaction(function () use ($requestId, $user, $status) {
            $req = MembershipRequest::with('membership.club')->whereKey($requestId)->lockForUpdate()->firstOrFail();
            if (! $this->canManageClub($user, $req->membership?->club_id)) abort(403);
            abort_if($req->status !== 'PENDING', 409, 'Cette demande a déjà été traitée.');
            if ($status === 'ACCEPTED') {
                abort_unless($req->payment_status === 'PAID', 422, 'Le paiement doit être confirmé par un administrateur avant validation.');
                $months = (int) ($req->duration_months ?? $req->membership?->duration_months ?? 0);
                abort_unless(Membership::isValidDuration($months), 422, 'La durée de cette formule est invalide.');
                $start = today();
                $req->update(['start_date' => $start, 'end_date' => $start->copy()->addMonthsNoOverflow($months)]);
            }
            $req->update(['status' => $status]);
            return $req;
        }, 3);

        return $this->successResponse($req->load(['user', 'membership.club'])->toRequestDto(), 'Membership request updated');
    }

    private function isAdmin($user): bool
    {
        return $this->clubs->isAdmin($user);
    }

    private function canManageClub($user, ?int $clubId): bool
    {
        if ($this->clubs->isAdmin($user)) {
            return true;
        }

        $club = $this->clubs->managedClub($user);

        return $club !== null && $clubId !== null && (int) $club->id === (int) $clubId;
    }

    private function canManageCatalogClub(?User $user, int $clubId): bool
    {
        $club = $this->clubs->managedClub($user);

        return $club !== null && (int) $club->id === $clubId;
    }
}
