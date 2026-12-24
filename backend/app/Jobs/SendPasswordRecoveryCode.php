<?php

namespace App\Jobs;

use App\Exceptions\SafeErrors;
use App\Mail\PasswordRecoveryCode;
use App\Services\PasswordRecovery;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\ConfigurationUrlParser;
use Illuminate\Support\Facades\Mail;
use LogicException;
use RuntimeException;
use Throwable;

class SendPasswordRecoveryCode implements ShouldQueue, ShouldBeEncrypted
{
    use Queueable;

    public int $tries = 1;

    public function __construct(private string $email, private string $language) {}

    public function handle(PasswordRecovery $recovery): void
    {
        $mailer = config('mail.password_recovery_mailer');
        $config = config('mail.driver') ? config('mail') : config("mail.mailers.{$mailer}", []);
        $transport = isset($config['url'])
            ? (new ConfigurationUrlParser)->parseConfiguration($config)['driver'] ?? null
            : ($config['transport'] ?? $config['driver'] ?? null);
        // Composite transports can fall back to the log mailer.
        if (! in_array($transport, ['smtp', 'sendmail', 'ses', 'ses-v2', 'postmark', 'resend'], true)) {
            throw new LogicException('Password recovery requires a direct delivery mailer.');
        }

        $challenge = $recovery->issue($this->email);
        if ($challenge) {
            [$recipient, $code] = $challenge;
            try {
                Mail::mailer($mailer)->to($recipient)->locale($this->language)->send(new PasswordRecoveryCode($code));
            } catch (Throwable $error) {
                $recovery->invalidate($recipient);
                SafeErrors::report($error);
                // Keep provider diagnostics out of the failed job payload.
                throw new RuntimeException('Password recovery email delivery failed.');
            }
        }
    }
}
