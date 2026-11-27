<?php

namespace App\Services;

use App\Exceptions\SafeErrors;
use App\Jobs\SendRegistrationEmail;
use App\Mail\RegistrationEmailEvent;
use App\Models\AuditEvent;
use App\Models\CompetitionEntry;
use App\Models\Guest;
use App\Models\RegistrationEmailDelivery;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Throwable;

use function Illuminate\Support\defer;

class RegistrationEmails
{
    public function record(
        AuditEvent $audit,
        TournamentRegistration|CompetitionEntry $entry,
        Tournament $tournament,
        User|Guest|null $participant,
        RegistrationEmailEvent $event,
    ): void {
        if (! $participant || ! filter_var($participant->email, FILTER_VALIDATE_EMAIL)) {
            return;
        }

        $name = trim(($participant->first_name ?? '').' '.($participant->last_name ?? ''));
        $delivery = RegistrationEmailDelivery::firstOrCreate(
            ['audit_event_id' => $audit->id, 'entry_id' => $entry->id],
            ['payload' => [
                'email' => $participant->email,
                'playerName' => $name !== '' ? $name : $participant->name,
                'tournamentName' => $tournament->name,
                'tournamentDate' => $tournament->date?->copy()->setTimezone(TournamentTimeZone::NAME)->locale('fr')->isoFormat('LL [à] HH:mm'),
                'status' => RegistrationPayments::registrationStatus($entry),
                'event' => $event->value,
            ]],
        );

        DB::afterCommit(function () use ($delivery) {
            if (app()->bound('request') && request()->route()) {
                defer(fn () => $this->dispatch($delivery->id))->always();
            } else {
                $this->dispatch($delivery->id);
            }
        });
    }

    public function retryPending(): void
    {
        $this->pending()->select('id')
            ->eachById(fn (RegistrationEmailDelivery $delivery) => $this->dispatch($delivery->id));
    }

    private function dispatch(int $id): void
    {
        $reservedAt = now();
        $reserved = false;
        try {
            $reserved = (bool) $this->pending()->whereKey($id)->update(['queue_reserved_at' => $reservedAt]);
            if ($reserved) {
                SendRegistrationEmail::dispatch($id);
            }
        } catch (Throwable $error) {
            if ($reserved) {
                rescue(fn () => RegistrationEmailDelivery::whereKey($id)
                    ->whereNull('attempted_at')->where('queue_reserved_at', $reservedAt)
                    ->update(['queue_reserved_at' => null]));
            }
            try {
                Log::error('Échec de la mise en file d’un email d’inscription.', [
                    'delivery_id' => $id,
                    'error_type' => $error::class,
                ]);
            } catch (Throwable) {
                SafeErrors::report($error);
            }
        }
    }

    private function pending(): Builder
    {
        // Reclaim an unprocessed reservation if the process stopped before the queue accepted it.
        return RegistrationEmailDelivery::whereNull('attempted_at')->whereNull('failed_at')
            ->where(fn (Builder $query) => $query->whereNull('queue_reserved_at')
                ->orWhere('queue_reserved_at', '<=', now()->subHour()));
    }
}
