<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\ClubSubscription;
use App\Models\ClubSubscriptionPayment;
use App\Models\User;
use App\Services\ClubScopeService;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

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
        $query = ClubSubscriptionPayment::with(['club', 'subscription.member', 'dueDate', 'recordedBy']);
        if (! $this->clubs->isAdmin($user)) $query->where('club_id', $club->id);
        elseif ($filters['clubId'] ?? null) $query->where('club_id', $filters['clubId']);
        if ($filters['status'] ?? null) $query->where('status', $filters['status']);
        if ($search = trim((string) ($filters['search'] ?? ''))) {
            $query->whereHas('subscription.member', fn (Builder $member) => $member
                ->where('first_name', 'like', "%{$search}%")->orWhere('last_name', 'like', "%{$search}%"));
        }
        $totals = (clone $query)->reorder()->selectRaw("SUM(CASE WHEN status = 'PAID' THEN amount ELSE 0 END) AS paid_total, SUM(CASE WHEN status = 'PENDING' THEN amount ELSE 0 END) AS pending_total")->first();
        $page = $query->orderByDesc('created_at')->paginate($filters['perPage'] ?? 20);

        return $this->successResponse($page->getCollection()->map(fn (ClubSubscriptionPayment $payment) => $payment->toPaymentDto())->all(), extra: [
            'pagination' => ['currentPage' => $page->currentPage(), 'perPage' => $page->perPage(), 'total' => $page->total(), 'lastPage' => $page->lastPage()],
            'totals' => ['paid' => (float) ($totals->paid_total ?? 0), 'pending' => (float) ($totals->pending_total ?? 0)],
            'clubs' => $this->clubs->isAdmin($user) ? Club::orderBy('name')->get()->map(fn (Club $item) => ['id' => (string) $item->id, 'name' => $item->localizedName()])->values()->all() : [],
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
            'status' => ['required', Rule::in(ClubSubscriptionPayment::STATUSES)],
            'method' => ['nullable', 'string', 'max:40'],
            'reference' => ['nullable', 'string', 'max:120'],
            'paidAt' => ['nullable', 'date'],
            'notes' => ['nullable', 'string', 'max:4000'],
        ]);

        $payment = DB::transaction(function () use ($request, $user, $club, $data) {
            $subscription = ClubSubscription::whereKey($data['clubSubscriptionId'])->lockForUpdate()->firstOrFail();
            abort_unless($this->clubs->isAdmin($user) || (int) $subscription->club_id === (int) $club->id, 404);
            $dueDateId = $data['dueDateId'] ?? null;
            if ($dueDateId) {
                abort_unless(DB::table('club_subscription_due_dates')->where('id', $dueDateId)->where('club_subscription_id', $subscription->id)->exists(), 422, 'Cette échéance ne correspond pas à l’abonnement choisi.');
            }
            if ($data['status'] === 'PENDING' && ! empty($data['paidAt'])) {
                abort(422, 'Un paiement en attente ne peut pas avoir de date d’encaissement.');
            }
            $payment = ClubSubscriptionPayment::create([
                'club_id' => $subscription->club_id,
                'club_subscription_id' => $subscription->id,
                'due_date_id' => $dueDateId,
                'recorded_by_user_id' => $user->id,
                'amount' => $data['amount'],
                'currency' => 'MAD',
                'status' => $data['status'],
                'method' => $data['method'] ?? null,
                'reference' => $data['reference'] ?? null,
                'paid_at' => $data['status'] === 'PAID' ? ($data['paidAt'] ?? now()) : null,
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

        return $this->successResponse($payment->load(['club', 'subscription.member', 'dueDate', 'recordedBy'])->toPaymentDto(), 'Paiement enregistré.', 201);
    }

    public function markPaid(Request $request, ClubSubscriptionPayment $payment): JsonResponse
    {
        $user = $request->user();
        $club = $this->managerClub($user);
        abort_unless($user && ($this->clubs->isAdmin($user) || $club), 403);
        abort_unless($this->clubs->isAdmin($user) || (int) $payment->club_id === (int) $club->id, 404);
        abort_if($payment->status === 'PAID', 409, 'Ce paiement est déjà encaissé.');

        $data = $request->validate([
            'paidAt' => ['nullable', 'date'],
            'method' => ['sometimes', 'nullable', 'string', 'max:40'],
            'reference' => ['sometimes', 'nullable', 'string', 'max:120'],
        ]);
        DB::transaction(function () use ($request, $payment, $data) {
            $payment = ClubSubscriptionPayment::whereKey($payment->id)->lockForUpdate()->firstOrFail();
            abort_if($payment->status === 'PAID', 409, 'Ce paiement est déjà encaissé.');
            $payment->update([
                'status' => 'PAID',
                'paid_at' => $data['paidAt'] ?? now(),
                'method' => $data['method'] ?? $payment->method,
                'reference' => $data['reference'] ?? $payment->reference,
            ]);
            AuditEvent::record($request->user(), 'club.payment.confirm', $payment, [
                'clubId' => (string) $payment->club_id,
                'amount' => (float) $payment->amount,
                'currency' => $payment->currency,
            ]);
        }, 3);

        return $this->successResponse($payment->fresh()->load(['club', 'subscription.member', 'dueDate', 'recordedBy'])->toPaymentDto(), 'Paiement marqué comme encaissé.');
    }

    private function managerClub(?User $user): ?Club
    {
        return $this->clubs->managedClub($user);
    }
}
