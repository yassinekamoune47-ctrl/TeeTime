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
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\Response;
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

        $query = ClubMember::with(['membership', 'club', 'creator']);
        if (! $isAdmin) $query->where('club_id', $club->id);
        elseif ($selectedClubId = $filters['clubId'] ?? null) $query->where('club_id', $selectedClubId);
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(fn (Builder $q) => $q->where('last_name', 'like', "%{$search}%")
                ->orWhere('first_name', 'like', "%{$search}%")
                ->orWhere('phone', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%")
                ->orWhere('cin_number', 'like', '%'.strtoupper($search).'%'));
        }
        if ($status = $filters['status'] ?? null) $query->where('status', $status);
        if ($membershipId = $filters['membershipId'] ?? null) $query->where('membership_id', $membershipId);

        $paginator = $query->orderBy('last_name')->orderBy('first_name')->paginate($filters['perPage'] ?? 10);
        $summaryQuery = ClubMember::query();
        if (! $isAdmin) $summaryQuery->where('club_id', $club->id);
        elseif ($selectedClubId = $filters['clubId'] ?? null) $summaryQuery->where('club_id', $selectedClubId);
        $summary = [
            'total' => (clone $summaryQuery)->count(),
            'active' => (clone $summaryQuery)->where('status', 'ACTIF')->count(),
            'inactive' => (clone $summaryQuery)->whereIn('status', ['EXPIRE', 'SUSPENDU'])->count(),
            'newThisMonth' => (clone $summaryQuery)->where('created_at', '>=', now()->startOfMonth())->count(),
        ];
        return $this->successResponse($paginator->getCollection()->map(fn (ClubMember $member) => $member->toMemberDto(false))->all(), extra: [
            'pagination' => ['currentPage' => $paginator->currentPage(), 'perPage' => $paginator->perPage(), 'total' => $paginator->total(), 'lastPage' => $paginator->lastPage()],
            'summary' => $summary,
            'membershipTypes' => Membership::with('club')
                ->when(! $isAdmin, fn ($plans) => $plans->where('club_id', $club->id))
                ->where('status', 'ACTIVE')
                ->whereIn('duration_months', Membership::ALLOWED_DURATIONS)
                ->orderBy('title')->get()->map(fn (Membership $membership) => [
                    'id' => (string) $membership->id,
                    'name' => $membership->localizedTitle(),
                    'price' => (float) $membership->price,
                    'durationMonths' => (int) $membership->duration_months,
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
        $data = $this->validated($request, $club, $this->clubs->isAdmin($user), true);
        $data['club_id'] = $club->id;
        $data['user_id'] = $data['email'] ? User::where('email', $data['email'])->value('id') : null;
        $data['created_by'] = $user->id;
        $data['creation_source'] = $this->clubs->isAdmin($user) ? 'ADMIN' : 'MANAGER';

        $member = DB::transaction(function () use ($user, $data) {
            if ($data['membership_id']) {
                $plan = Membership::whereKey($data['membership_id'])->where('club_id', $data['club_id'])
                    ->where('status', 'ACTIVE')->whereIn('duration_months', Membership::ALLOWED_DURATIONS)->lockForUpdate()->firstOrFail();
                $data['membership_price_snapshot'] = $plan->price;
                $data['membership_duration_months_snapshot'] = $plan->duration_months;
            }
            $member = ClubMember::create($data);
            AuditEvent::record($user, 'club_member.create', $member, ['clubId' => (string) $member->club_id, 'status' => $member->status]);
            return $member;
        });

        return $this->successResponse($member->load(['membership', 'club', 'creator'])->toMemberDto(), 'Member created.', 201);
    }

    public function show(Request $request, ClubMember $clubMember): JsonResponse
    {
        if (! $this->canManage($request->user(), $clubMember)) return $this->errorResponse('Member not found.', 404);

        return $this->successResponse($clubMember->load([
            'membership', 'club', 'creator', 'clubSubscriptions.membership', 'clubSubscriptions.club', 'clubSubscriptions.member', 'clubSubscriptions.dueDates', 'clubSubscriptions.payments',
        ])->toMemberDto());
    }

    public function update(Request $request, ClubMember $clubMember): JsonResponse
    {
        $user = $request->user();
        if (! $this->canManage($user, $clubMember)) return $this->errorResponse('Member not found.', 404);
        $club = $this->clubs->isAdmin($user)
            ? Club::findOrFail($request->validate(['clubId' => ['required', 'integer', 'exists:clubs,id']])['clubId'])
            : $clubMember->club;
        $data = $this->validated($request, $club, $this->clubs->isAdmin($user), false, $clubMember);
        $data['club_id'] = $club->id;
        $data['user_id'] = $data['email'] ? User::where('email', $data['email'])->value('id') : null;
        DB::transaction(function () use ($user, $clubMember, $data) {
            if ((string) ($data['membership_id'] ?? '') !== (string) ($clubMember->membership_id ?? '')) {
                if ($data['membership_id']) {
                    $plan = Membership::whereKey($data['membership_id'])->where('club_id', $data['club_id'])
                        ->where('status', 'ACTIVE')->whereIn('duration_months', Membership::ALLOWED_DURATIONS)->lockForUpdate()->firstOrFail();
                    $data['membership_price_snapshot'] = $plan->price;
                    $data['membership_duration_months_snapshot'] = $plan->duration_months;
                } else {
                    $data['membership_price_snapshot'] = null;
                    $data['membership_duration_months_snapshot'] = null;
                }
            }
            $clubMember->update($data);
            AuditEvent::record($user, 'club_member.update', $clubMember, ['clubId' => (string) $clubMember->club_id, 'fields' => array_keys($data)]);
        });

        return $this->successResponse($clubMember->refresh()->load(['membership', 'club', 'creator'])->toMemberDto(), 'Member updated.');
    }

    public function destroy(Request $request, ClubMember $clubMember): JsonResponse
    {
        $user = $request->user();
        if (! $this->canManage($user, $clubMember)) return $this->errorResponse('Member not found.', 404);

        DB::transaction(function () use ($user, $clubMember) {
            $clubMember->delete();
            AuditEvent::record($user, 'club_member.delete', $clubMember, [
                'clubId' => (string) $clubMember->club_id,
                'deletionType' => 'soft',
            ]);
        });

        return $this->successResponse(null, 'Member deleted.');
    }

    private function validated(Request $request, Club $club, bool $isAdmin, bool $creating = false, ?ClubMember $member = null): array
    {
        if ($request->filled('cinNumber')) {
            $request->merge(['cinNumber' => strtoupper(preg_replace('/\s+/', '', (string) $request->input('cinNumber')))]);
        }
        $cinUnique = Rule::unique('club_members', 'cin_number')->where('club_id', $club->id);
        if ($member) $cinUnique->ignore($member->id);
        $membershipRule = Rule::exists('memberships', 'id')->where('club_id', $club->id);
        if (! $member || (string) $request->input('membershipId') !== (string) $member->membership_id) {
            $membershipRule->where('status', 'ACTIVE')
                // Keep legacy catalog rows unchanged while only allowing the current duration whitelist.
                ->where(fn ($query) => $query->whereIn('duration_months', Membership::ALLOWED_DURATIONS));
        }
        $validated = $request->validate([
            'clubId' => $isAdmin ? ['required', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'lastName' => ['required', 'string', 'max:120'],
            'firstName' => ['required', 'string', 'max:120'],
            'gender' => $request->isMethod('post')
                ? ['required', Rule::in(['MALE', 'FEMALE'])]
                : ['nullable', Rule::in(['MALE', 'FEMALE'])],
            'phone' => ['required', 'string', 'regex:/^[0-9]{10}$/'],
            'cinNumber' => ['nullable', 'string', 'regex:/^[A-Z]{1,2}[0-9]{3,7}$/', $cinUnique],
            'birthDate' => ['nullable', 'date_format:Y-m-d', 'after:1900-01-01', 'before:today'],
            'emergencyContactName' => ['nullable', 'string', 'max:120'],
            'emergencyContactPhone' => ['nullable', 'string', 'regex:/^[0-9]{10}$/'],
            'email' => ['nullable', 'email:rfc', 'max:255'],
            'address' => ['nullable', 'string', 'max:2000'],
            'status' => ['required', Rule::in(ClubMember::STATUSES)],
            'membershipId' => [$isAdmin && $creating ? 'required' : 'nullable', 'integer', $membershipRule],
        ], [
            'membershipId.required' => 'Choisissez une formule active pour cet adhérent.',
            'membershipId.exists' => 'Choisissez une formule active appartenant à ce club.',
            'gender.required' => 'Sélectionnez une civilité.',
            'gender.in' => 'Sélectionnez une civilité valide.',
            'phone.required' => 'Le numéro de téléphone doit contenir 10 chiffres.',
            'phone.regex' => 'Le numéro de téléphone doit contenir 10 chiffres.',
            'cinNumber.regex' => 'Le numéro CIN doit contenir 1 ou 2 lettres suivies de chiffres (ex. BE123456).',
            'cinNumber.unique' => 'Ce numéro CIN est déjà utilisé par un adhérent de ce club.',
            'birthDate.before' => 'La date de naissance doit être antérieure à aujourd’hui.',
            'birthDate.after' => 'La date de naissance n’est pas valide.',
            'birthDate.date_format' => 'La date de naissance n’est pas valide.',
            'emergencyContactPhone.regex' => 'Le téléphone du contact d’urgence doit contenir 10 chiffres.',
        ]);

        return [
            'last_name' => $validated['lastName'],
            'first_name' => $validated['firstName'],
            'gender' => $validated['gender'] ?? null,
            'phone' => $validated['phone'],
            'email' => $validated['email'] ?? null,
            'address' => $validated['address'] ?? null,
            'status' => $validated['status'],
            'membership_id' => $validated['membershipId'] ?? null,
            // Optional identity fields are only written when sent, so older clients cannot erase them.
            ...$this->presentFields($request, $validated, [
                'cinNumber' => 'cin_number',
                'birthDate' => 'birth_date',
                'emergencyContactName' => 'emergency_contact_name',
                'emergencyContactPhone' => 'emergency_contact_phone',
            ]),
        ];
    }

    private function presentFields(Request $request, array $validated, array $map): array
    {
        $fields = [];
        foreach ($map as $input => $column) {
            if (! $request->exists($input)) continue;
            $value = $validated[$input] ?? null;
            $fields[$column] = is_string($value) && trim($value) === '' ? null : $value;
        }

        return $fields;
    }

    public function showCin(Request $request, ClubMember $clubMember, string $side): Response
    {
        if (! $this->canManage($request->user(), $clubMember)) abort(404);
        $path = $clubMember->cinPath($side);
        if (! $path || ! Storage::disk('local')->exists($path)) abort(404);

        return Storage::disk('local')->response($path, null, [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline',
        ]);
    }

    public function uploadCin(Request $request, ClubMember $clubMember, string $side): JsonResponse
    {
        $user = $request->user();
        if (! $this->canManage($user, $clubMember)) return $this->errorResponse('Member not found.', 404);
        $request->validate([
            'file' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:5120'],
        ], [
            'file.required' => 'Choisissez une image ou un PDF de la CIN.',
            'file.mimes' => 'Formats acceptés : JPG, PNG, WEBP ou PDF.',
            'file.max' => 'Le fichier ne doit pas dépasser 5 Mo.',
            'file.uploaded' => 'Le fichier ne doit pas dépasser 5 Mo.',
        ]);

        $column = $side === 'back' ? 'cin_back_path' : 'cin_front_path';
        $previous = $clubMember->{$column};
        $path = $request->file('file')->store("club-members/{$clubMember->id}", 'local');
        $clubMember->update([$column => $path]);
        if ($previous && $previous !== $path) Storage::disk('local')->delete($previous);
        AuditEvent::record($user, 'club_member.cin_upload', $clubMember, ['clubId' => (string) $clubMember->club_id, 'side' => $side]);

        return $this->successResponse($clubMember->refresh()->load(['membership', 'club'])->toMemberDto(false), 'CIN uploaded.');
    }

    public function deleteCin(Request $request, ClubMember $clubMember, string $side): JsonResponse
    {
        $user = $request->user();
        if (! $this->canManage($user, $clubMember)) return $this->errorResponse('Member not found.', 404);
        $column = $side === 'back' ? 'cin_back_path' : 'cin_front_path';
        if ($path = $clubMember->{$column}) {
            $clubMember->update([$column => null]);
            Storage::disk('local')->delete($path);
            AuditEvent::record($user, 'club_member.cin_delete', $clubMember, ['clubId' => (string) $clubMember->club_id, 'side' => $side]);
        }

        return $this->successResponse($clubMember->refresh()->load(['membership', 'club'])->toMemberDto(false), 'CIN removed.');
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
