<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\ClubMember;
use App\Models\ClubSubscription;
use App\Models\ClubSubscriptionPayment;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class ClubSubscriptionPaymentController extends Controller
{
    use ApiResponseTrait;

    public function __construct(private readonly ClubScopeService $clubs) {}

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        $filters = $request->validate([
            'status' => ['nullable', Rule::in(ClubSubscriptionPayment::STATUSES)],
            'clubId' => $this->clubs->isAdmin($user) ? ['nullable', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
            'search' => ['nullable', 'string', 'max:120'],
            'page' => ['nullable', 'integer', 'min:1'],
            'perPage' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);
        $query = ClubSubscriptionPayment::with(['club', 'subscription.member', 'subscription.membership', 'dueDate', 'recordedBy']);
        if (! $this->clubs->isAdmin($user)) $query->where('club_id', $club->id);
        elseif ($filters['clubId'] ?? null) $query->where('club_id', $filters['clubId']);
        if ($filters['status'] ?? null) $query->where('status', $filters['status']);
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(fn (Builder $outer) => $outer
                ->whereHas('subscription.member', fn (Builder $member) => $member
                    ->where('first_name', 'like', "%{$search}%")
                    ->orWhere('last_name', 'like', "%{$search}%")
                    ->orWhere('cin_number', 'like', "%{$search}%"))
                ->orWhere('reference', 'like', "%{$search}%"));
        }
        $totals = (clone $query)->reorder()->selectRaw("SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END) AS paid_total, SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END) AS pending_total")->first();
        $page = $query->orderByDesc('created_at')->paginate($filters['perPage'] ?? 20);

        return $this->successResponse($page->getCollection()->map(fn (ClubSubscriptionPayment $payment) => $payment->toPaymentDto())->all(), extra: [
            'pagination' => ['currentPage' => $page->currentPage(), 'perPage' => $page->perPage(), 'total' => $page->total(), 'lastPage' => $page->lastPage()],
            'totals' => ['paid' => (float) ($totals->paid_total ?? 0), 'pending' => (float) ($totals->pending_total ?? 0)],
            'clubs' => $this->clubs->isAdmin($user) ? Club::orderBy('name')->get()->map(fn (Club $item) => ['id' => (string) $item->id, 'name' => $item->localizedName()])->values()->all() : [],
        ]);
    }

    /**
     * Feeds the "record a payment" dialog: the members to choose from, each with the
     * subscriptions they hold and how much is still open on them.
     */
    public function options(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        $filters = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'memberId' => ['nullable', 'integer'],
            'clubId' => $this->clubs->isAdmin($user) ? ['nullable', 'integer', 'exists:clubs,id'] : [Rule::prohibitedIf(true)],
        ]);

        $query = ClubMember::with(['clubSubscriptions.membership', 'clubSubscriptions.dueDates', 'clubSubscriptions.payments']);
        if (! $this->clubs->isAdmin($user)) $query->where('club_id', $club->id);
        elseif ($filters['clubId'] ?? null) $query->where('club_id', $filters['clubId']);
        // Opened from a fiche adhérent: that one member, whatever the search box holds.
        if ($memberId = $filters['memberId'] ?? null) $query->whereKey($memberId);
        elseif ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->where(fn (Builder $member) => $member
                ->where('first_name', 'like', "%{$search}%")
                ->orWhere('last_name', 'like', "%{$search}%")
                ->orWhere('cin_number', 'like', "%{$search}%"));
        }

        $members = $query->orderBy('last_name')->orderBy('first_name')->limit(60)->get()
            ->map(fn (ClubMember $member) => [
                'id' => (string) $member->id,
                'fullName' => trim($member->first_name.' '.$member->last_name),
                'cinNumber' => $member->cin_number,
                'status' => $member->status,
                'subscriptions' => $member->clubSubscriptions
                    ->sortByDesc('start_date')
                    ->map(fn (ClubSubscription $subscription) => array_merge([
                        'id' => (string) $subscription->id,
                        'membershipTitle' => $subscription->membership_title_snapshot ?: $subscription->membership?->localizedTitle(),
                        'durationMonths' => $subscription->duration_months_snapshot,
                        'periodicity' => $subscription->periodicity,
                        'startDate' => $subscription->start_date->toDateString(),
                        'endDate' => $subscription->end_date->toDateString(),
                        'status' => $subscription->currentStatus(),
                        'currency' => 'MAD',
                        'dueDates' => $subscription->dueDates->where('schedule_version', $subscription->schedule_version)
                            ->map(fn ($due) => ['id' => (string) $due->id, 'dueDate' => $due->due_date->toDateString(), 'amount' => (float) $due->amount])
                            ->values()->all(),
                    ], $subscription->settlement()))
                    ->values()->all(),
            ])->values()->all();

        return $this->successResponse($members, extra: [
            'methods' => ClubSubscriptionPayment::METHODS,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        $data = $request->validate([
            'clubSubscriptionId' => ['required', 'integer', 'exists:club_subscriptions,id'],
            'dueDateId' => ['nullable', 'integer', 'exists:club_subscription_due_dates,id'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:99999999.99'],
            'method' => ['nullable', Rule::in(ClubSubscriptionPayment::METHODS)],
            'methodDetail' => ['nullable', 'string', 'max:60', 'required_if:method,AUTRE'],
            'reference' => ['nullable', 'string', 'max:120'],
            'attachment' => ['nullable', 'file', 'mimes:'.implode(',', ClubSubscriptionPayment::ATTACHMENT_MIMES), 'max:'.ClubSubscriptionPayment::ATTACHMENT_MAX_KB],
            'notes' => ['nullable', 'string', 'max:4000'],
        ], [
            'amount.required' => 'Indiquez le montant remis par l’adhérent.',
            'amount.gt' => 'Le montant doit être supérieur à 0 MAD.',
            'method.in' => 'Choisissez un moyen de paiement proposé.',
            'methodDetail.required_if' => 'Précisez le moyen de paiement utilisé.',
            'attachment.mimes' => 'Formats acceptés : JPG, PNG, WEBP ou PDF.',
            'attachment.max' => 'La pièce jointe ne doit pas dépasser 5 Mo.',
            'attachment.uploaded' => 'La pièce jointe ne doit pas dépasser 5 Mo.',
        ]);

        $payment = DB::transaction(function () use ($request, $user, $club, $data) {
            $subscription = ClubSubscription::whereKey($data['clubSubscriptionId'])->lockForUpdate()->firstOrFail();
            abort_unless($this->clubs->isAdmin($user) || (int) $subscription->club_id === (int) $club->id, 404);
            $dueDateId = $data['dueDateId'] ?? null;
            if ($dueDateId) {
                abort_unless(DB::table('club_subscription_due_dates')->where('id', $dueDateId)->where('club_subscription_id', $subscription->id)->exists(), 422, 'Cette échéance ne correspond pas à l’abonnement choisi.');
            }

            // Drafts already count against the balance, so this also blocks recording the same money twice.
            $remaining = $subscription->settlement()['remainingAmount'];
            if (round((float) $data['amount'], 2) > $remaining + 0.005) {
                throw ValidationException::withMessages([
                    'amount' => $remaining <= 0
                        ? 'Cet abonnement est déjà entièrement réglé.'
                        : sprintf('Le montant dépasse le reste à payer (%s MAD).', number_format($remaining, 2, ',', ' ')),
                ]);
            }

            $path = $request->hasFile('attachment')
                ? $request->file('attachment')->store("club-payments/{$subscription->club_id}", 'local')
                : null;

            $payment = ClubSubscriptionPayment::create([
                'club_id' => $subscription->club_id,
                'club_subscription_id' => $subscription->id,
                'due_date_id' => $dueDateId,
                'recorded_by_user_id' => $user->id,
                'amount' => $data['amount'],
                'currency' => 'MAD',
                'status' => ClubSubscriptionPayment::STATUS_DRAFT,
                'method' => $data['method'] ?? null,
                'method_detail' => ($data['method'] ?? null) === 'AUTRE' ? ($data['methodDetail'] ?? null) : null,
                'reference' => $data['reference'] ?? null,
                'attachment_path' => $path,
                'paid_at' => null,
                'notes' => $data['notes'] ?? null,
            ]);
            AuditEvent::record($user, 'club.payment.record', $payment, [
                'clubId' => (string) $subscription->club_id,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
                'status' => $payment->status,
            ]);

            return $payment;
        }, 3);

        return $this->successResponse($this->present($payment), 'Paiement enregistré en brouillon.', 201);
    }

    /** Validates a draft: the payment becomes comptabilisé and stops being editable. */
    public function markPaid(Request $request, ClubSubscriptionPayment $payment): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        abort_unless($this->clubs->isAdmin($user) || (int) $payment->club_id === (int) $club->id, 404);
        abort_if(! $payment->isDraft(), 409, 'Ce paiement est déjà comptabilisé.');

        $data = $request->validate([
            'paidAt' => ['nullable', 'date'],
            'method' => ['sometimes', 'nullable', Rule::in(ClubSubscriptionPayment::METHODS)],
            'methodDetail' => ['sometimes', 'nullable', 'string', 'max:60'],
            'reference' => ['sometimes', 'nullable', 'string', 'max:120'],
        ], [
            'method.in' => 'Choisissez un moyen de paiement proposé.',
        ]);
        DB::transaction(function () use ($request, $payment, $data) {
            $locked = ClubSubscriptionPayment::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            abort_if(! $locked->isDraft(), 409, 'Ce paiement est déjà comptabilisé.');
            $method = array_key_exists('method', $data) ? $data['method'] : $locked->method;
            $locked->update([
                'status' => ClubSubscriptionPayment::STATUS_POSTED,
                'paid_at' => $data['paidAt'] ?? now(),
                'method' => $method,
                'method_detail' => $method === 'AUTRE' ? ($data['methodDetail'] ?? $locked->method_detail) : null,
                'reference' => $data['reference'] ?? $locked->reference,
            ]);
            AuditEvent::record($request->user(), 'club.payment.confirm', $locked, [
                'clubId' => (string) $locked->club_id,
                'amount' => (float) $locked->amount,
                'currency' => $locked->currency,
            ]);
        }, 3);

        return $this->successResponse($this->present($payment->fresh()), 'Paiement comptabilisé.');
    }

    /** Only a draft can be removed; a comptabilisé payment is part of the books. */
    public function destroy(Request $request, ClubSubscriptionPayment $payment): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        abort_unless($this->clubs->isAdmin($user) || (int) $payment->club_id === (int) $club->id, 404);
        abort_if(! $payment->isDraft(), 409, 'Un paiement comptabilisé ne peut pas être supprimé.');

        $path = $payment->attachment_path;
        AuditEvent::record($user, 'club.payment.discard', $payment, [
            'clubId' => (string) $payment->club_id,
            'amount' => (float) $payment->amount,
            'currency' => $payment->currency,
        ]);
        $payment->delete();
        if ($path) Storage::disk('local')->delete($path);

        return $this->successResponse(null, 'Brouillon supprimé.');
    }

    public function showAttachment(Request $request, ClubSubscriptionPayment $payment): Response
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        abort_unless($this->clubs->isAdmin($user) || (int) $payment->club_id === (int) $club->id, 404);
        abort_unless($payment->attachment_path && Storage::disk('local')->exists($payment->attachment_path), 404);

        return Storage::disk('local')->response($payment->attachment_path, null, [
            'Cache-Control' => 'private, no-store',
            'X-Content-Type-Options' => 'nosniff',
            'Content-Disposition' => 'inline',
        ]);
    }

    private function present(ClubSubscriptionPayment $payment): array
    {
        return $payment->load(['club', 'subscription.member', 'subscription.membership', 'dueDate', 'recordedBy'])->toPaymentDto();
    }

    private function managerClub(?User $user): ?Club
    {
        return $this->clubs->managedClub($user);
    }
}
