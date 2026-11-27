<?php

namespace App\Jobs;

use App\Mail\TournamentRegistrationEmail;
use App\Models\RegistrationEmailDelivery;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

class SendRegistrationEmail implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [60, 180];

    public int $timeout = 60;

    public bool $failOnTimeout = true;

    public function __construct(public readonly int $deliveryId) {}

    public function handle(): void
    {
        $delivery = RegistrationEmailDelivery::find($this->deliveryId);
        if (! $delivery || $delivery->attempted_at !== null) {
            return;
        }

        $details = $delivery->payload;
        $email = new TournamentRegistrationEmail($details);

        // Persist the claim before invoking SMTP. An ambiguous transport result must never resend.
        if (! RegistrationEmailDelivery::whereKey($this->deliveryId)->whereNull('attempted_at')->update(['attempted_at' => now()])) {
            return;
        }

        try {
            Mail::to($details['email'])->locale('fr')->send($email);
        } catch (Throwable $error) {
            $this->failed($error);

            return;
        }

        RegistrationEmailDelivery::whereKey($this->deliveryId)->update(['sent_at' => now()]);
    }

    public function failed(?Throwable $error): void
    {
        Log::error('Échec de l’envoi d’un email d’inscription.', [
            'delivery_id' => $this->deliveryId,
            'error_type' => $error ? $error::class : null,
        ]);
        RegistrationEmailDelivery::whereKey($this->deliveryId)->whereNull('sent_at')
            ->update(['failed_at' => now()]);
    }
}
