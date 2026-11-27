<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class PasswordRecoveryCode extends Mailable
{
    public function __construct(private string $code) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: __('Votre code de réinitialisation APEX Network'));
    }

    public function content(): Content
    {
        return new Content(text: 'emails.password-recovery', with: ['code' => $this->code]);
    }
}
