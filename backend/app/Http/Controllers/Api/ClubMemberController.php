<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\ClubMember;
use App\Models\Membership;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class ClubMemberController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $isAdmin = $this->clubs->isAdmin($user);
        $club = $isAdmin ? null : $this->clubs->managedClub($user);
        if (! $isAdmin && ! $club) return $this->errorResponse('Access denied.', 403);

        $membershipRule = Rule::exists('memberships', 'id');
        if (! $isAdmin) $membershipRule->where('club_id', $club->id);
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'status' => ['nullable', Rule::in(ClubMember::STATUSES)],
            'clubId' => $isAdmin ? ['nullable', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'membershipId' => ['nullable', 'integer', $membershipRule],
            'page' => ['nullable', 'integer', 'min:1'],
            'perPage' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $query = ClubMember::with(['membership', 'club']);
        if (! $isAdmin) $query->where('club_id', $club->id);
        elseif ($selectedClubId = $filters['clubId'] ?? null) $query->where('club_id', $selectedClubId);
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(fn (Builder $q) => $q->where('last_name', 'like', "%{$search}%")
                ->orWhere('first_name', 'like', "%{$search}%")
                ->orWhere('phone', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%"));
        }
        if ($status = $filters['status'] ?? null) $query->where('status', $status);
        if ($membershipId = $filters['membershipId'] ?? null) $query->where('membership_id', $membershipId);

        $paginator = $query->orderBy('last_name')->orderBy('first_name')->paginate($filters['perPage'] ?? 10);
        return $this->successResponse($paginator->getCollection()->map(fn (ClubMember $member) => $member->toMemberDto(false))->all(), extra: [
            'pagination' => ['currentPage' => $paginator->currentPage(), 'perPage' => $paginator->perPage(), 'total' => $paginator->total(), 'lastPage' => $paginator->lastPage()],
            'membershipTypes' => Membership::with('club')
                ->when(! $isAdmin, fn ($plans) => $plans->where('club_id', $club->id))
                ->orderBy('title')->get()->map(fn (Membership $membership) => [
                    'id' => (string) $membership->id,
                    'name' => $membership->localizedTitle(),
                    'clubId' => (string) $membership->club_id,
                    'clubName' => $membership->club?->localizedName(),
                ])->values()->all(),
            'clubs' => $isAdmin
                ? Club::orderBy('name')->get()->map(fn (Club $item) => ['id' => (string) $item->id, 'name' => $item->localizedName()])->values()->all()
                : [],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        if (! $this->isAuthorized($user)) return $this->errorResponse('Access denied.', 403);
        $club = $this->writeClub($request, $user);
        if (! $club) return $this->errorResponse('No club is assigned to this manager.', 403);
        $data = $this->validated($request, $club, $this->clubs->isAdmin($user));
        $data['club_id'] = $club->id;
        $data['user_id'] = $data['email'] ? User::where('email', $data['email'])->value('id') : null;

        $member = DB::transaction(function () use ($user, $data) {
            $member = ClubMember::create($data);
            AuditEvent::record($user, 'club_member.create', $member, ['clubId' => (string) $member->club_id, 'status' => $member->status]);
            return $member;
        });

        return $this->successResponse($member->load(['membership', 'club'])->toMemberDto(), 'Member created.', 201);
    }

    public function show(Request $request, ClubMember $clubMember): JsonResponse
    {
        if (! $this->canManage($request->user(), $clubMember)) return $this->errorResponse('Member not found.', 404);

        return $this->successResponse($clubMember->load(['membership', 'club'])->toMemberDto());
    }

    public function update(Request $request, ClubMember $clubMember): JsonResponse
    {
        $user = $request->user();
        if (! $this->canManage($user, $clubMember)) return $this->errorResponse('Member not found.', 404);
        $club = $this->clubs->isAdmin($user)
            ? Club::findOrFail($request->validate(['clubId' => ['required', 'integer', 'exists:clubs,id']])['clubId'])
            : $clubMember->club;
        $data = $this->validated($request, $club, $this->clubs->isAdmin($user));
        $data['club_id'] = $club->id;
        $data['user_id'] = $data['email'] ? User::where('email', $data['email'])->value('id') : null;
        DB::transaction(function () use ($user, $clubMember, $data) {
            $fields = array_keys($data);
            $clubMember->update($data);
            AuditEvent::record($user, 'club_member.update', $clubMember, ['clubId' => (string) $clubMember->club_id, 'fields' => $fields]);
        });

        return $this->successResponse($clubMember->refresh()->load(['membership', 'club'])->toMemberDto(), 'Member updated.');
    }

    private function validated(Request $request, Club $club, bool $isAdmin): array
    {
        $validated = $request->validate([
            'clubId' => $isAdmin ? ['required', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'lastName' => ['required', 'string', 'max:120'],
            'firstName' => ['required', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:32', User::PHONE_NUMBER_RULE],
            'email' => ['nullable', 'email:rfc', 'max:255'],
            'address' => ['nullable', 'string', 'max:2000'],
            'status' => ['required', Rule::in(ClubMember::STATUSES)],
            'membershipId' => ['nullable', 'integer', Rule::exists('memberships', 'id')->where('club_id', $club->id)],
        ], [
            'membershipId.exists' => 'The selected membership type does not belong to this club.',
            'phone.regex' => 'The phone number is invalid.',
        ]);

        return [
            'last_name' => $validated['lastName'],
            'first_name' => $validated['firstName'],
            'phone' => $validated['phone'] ?? null,
            'email' => $validated['email'] ?? null,
            'address' => $validated['address'] ?? null,
            'status' => $validated['status'],
            'membership_id' => $validated['membershipId'] ?? null,
        ];
    }

    private function writeClub(Request $request, User $user): ?Club
    {
        if ($this->clubs->isAdmin($user)) {
            $data = $request->validate(['clubId' => ['required', 'integer', 'exists:clubs,id']]);
            return Club::findOrFail($data['clubId']);
        }

        return $this->clubs->managedClub($user);
    }

    private function isAuthorized(?User $user): bool
    {
        return $this->clubs->isAdmin($user) || $this->clubs->isManager($user);
    }

    private function canManage(?User $user, ClubMember $member): bool
    {
        if (! $this->isAuthorized($user)) return false;
        if ($this->clubs->isAdmin($user)) return true;

        return (int) $this->clubs->managedClub($user)?->id === (int) $member->club_id;
    }
}
