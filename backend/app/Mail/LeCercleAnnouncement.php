<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class LeCercleAnnouncement extends Mailable
{
    public function __construct(
        public readonly string $title,
        public readonly string $announcement,
        public readonly string $unsubscribeUrl,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Le Cercle — '.$this->title);
    }

    public function content(): Content
    {
        return new Content(markdown: 'mail.le-cercle.announcement');
    }
}
