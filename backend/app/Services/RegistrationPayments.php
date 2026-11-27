<?php

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\CompetitionEntry;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RegistrationPayments
{
    public const PENDING = 'PENDING_PAYMENT';
    public const FAILED = 'PAYMENT_FAILED';
    public const FREE = 'NOT_REQUIRED';
    public const PAID = 'PAID';
    public const WAIVED = 'WAIVED';
    public const UNTRACKED = 'UNTRACKED';
    public const STATUSES = [self::PENDING, self::FAILED, self::FREE, self::PAID, self::WAIVED, self::UNTRACKED];
    private const SETTLED = [self::FREE, self::PAID, self::WAIVED];

    public static function initial(Tournament $tournament, bool $invitation = false): array
    {
        $paidEvent = (float) $tournament->entry_fee > 0;

        return [
            'payment_status' => $paidEvent ? self::PENDING : self::FREE,
            'payment_amount' => $tournament->entry_fee ?? 0,
            'invited_at' => $paidEvent && $invitation ? now() : null,
        ];
    }

    public static function settled(Builder $query): Builder
    {
        // Historical records retain their original registration status and have no payment evidence.
        return $query->where(fn ($row) => $row->whereNull('payment_status')->orWhereIn('payment_status', self::SETTLED));
    }

    public static function filters(Builder $query, Request $request): Builder
    {
        $data = $request->validate(['paymentStatus' => ['nullable', Rule::in(self::STATUSES)]]);
        $status = $data['paymentStatus'] ?? null;
        if ($status === self::UNTRACKED) {
            $query->whereNull('payment_status');
        } elseif ($status !== null) {
            $query->where('payment_status', $status);
        }

        return $query;
    }

    public static function registrationStatus(TournamentRegistration|CompetitionEntry $entry): string
    {
        if (in_array($entry->status, ['CANCELLED', 'REJECTED', 'WAITLISTED'], true)) {
            return $entry->status;
        }

        return match ($entry->payment_status) {
            self::FAILED => self::FAILED,
            self::PENDING => $entry->invited_at ? 'INVITED' : self::PENDING,
            default => $entry->status,
        };
    }

    public static function paymentDto(TournamentRegistration|CompetitionEntry $entry): array
    {
        return [
            'paymentStatus' => $entry->payment_status ?? self::UNTRACKED,
            'paymentAmount' => $entry->payment_amount === null ? null : (float) $entry->payment_amount,
        ];
    }

    public static function validate(Request $request): array
    {
        return $request->validate([
            'paymentStatus' => ['required', Rule::in([self::PENDING, self::FAILED, self::PAID, self::WAIVED])],
            'reason' => 'required_if:paymentStatus,WAIVED|nullable|string|max:1000',
        ], [
            'reason.required_if' => 'Indiquez la justification de l’exonération.',
        ]);
    }

    /** Called with the tournament and entry locked, like the existing registration decisions. */
    public function change(User $actor, Tournament $tournament, TournamentRegistration|CompetitionEntry $entry, array $data): ?AuditEvent
    {
        RegistrationService::assertAdmin($actor);
        $tournament->assertNotArchived();
        $previous = $entry->payment_status ?? self::UNTRACKED;
        $next = $data['paymentStatus'];
        if (in_array($entry->status, ['CANCELLED', 'REJECTED'], true)) {
            throw ValidationException::withMessages(['paymentStatus' => 'Cette inscription est définitive.']);
        }
        if ($previous === $next) {
            return null;
        }
        $allowed = match ($previous) {
            self::PENDING => [self::FAILED, self::PAID, self::WAIVED],
            self::FAILED => [self::PENDING, self::PAID, self::WAIVED],
            self::UNTRACKED => [self::PAID, self::WAIVED],
            default => [],
        };
        $amount = $entry->payment_amount ?? $tournament->entry_fee;
        if (! in_array($next, $allowed, true) || (float) $amount <= 0) {
            throw ValidationException::withMessages(['paymentStatus' => 'Ce changement de statut de paiement est indisponible.']);
        }
        $reason = trim($data['reason'] ?? '');
        if ($next === self::WAIVED && $reason === '') {
            throw ValidationException::withMessages(['reason' => 'Indiquez la justification de l’exonération.']);
        }

        $before = self::registrationStatus($entry);
        $settling = in_array($next, [self::PAID, self::WAIVED], true);
        $managed = $entry instanceof CompetitionEntry;
        if ($settling && $before !== 'CONFIRMED') {
            $confirmed = $managed
                ? $tournament->competitionEntries()->where('status', 'CONFIRMED')->count()
                : $tournament->confirmedRegistrations()->count();
            if ($tournament->max_participants !== null && $confirmed >= $tournament->max_participants) {
                throw ValidationException::withMessages(['paymentStatus' => 'Le tournoi est complet.']);
            }
        }
        $entry->update([
            'payment_status' => $next, 'payment_amount' => $amount,
            'status' => $managed && $settling ? 'CONFIRMED' : $entry->status,
        ]);

        return AuditEvent::record($actor, $next === self::WAIVED ? 'registration.fee_waived' : 'registration.payment_changed', $entry, [
            'tournamentId' => (string) $tournament->id,
            'previousPaymentStatus' => $previous, 'paymentStatus' => $next,
            'previousStatus' => $before, 'status' => self::registrationStatus($entry),
            'amount' => (string) $amount, 'reason' => $next === self::WAIVED ? $reason : null,
        ]);
    }
}
