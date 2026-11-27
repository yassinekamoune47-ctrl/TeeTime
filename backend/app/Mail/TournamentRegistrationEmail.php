<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class TournamentRegistrationEmail extends Mailable
{
    public function __construct(private array $details) {}

    public function envelope(): Envelope
    {
        $subject = match (RegistrationEmailEvent::from($this->details['event'])) {
            RegistrationEmailEvent::Registered => 'Votre inscription au tournoi a été enregistrée',
            RegistrationEmailEvent::Confirmed => 'Votre inscription au tournoi a été confirmée',
            RegistrationEmailEvent::Cancelled => 'Votre inscription au tournoi a été annulée',
        };

        return new Envelope(subject: 'APEX Network — '.$subject);
    }

    public function content(): Content
    {
        $status = match ($this->details['status']) {
            'CONFIRMED' => 'Confirmée',
            'PENDING' => 'En attente de validation',
            'WAITLISTED' => 'Sur liste d’attente',
            'PENDING_PAYMENT' => 'En attente de paiement',
            'CANCELLED' => 'Annulée',
        };
        $message = match (RegistrationEmailEvent::from($this->details['event'])) {
            RegistrationEmailEvent::Confirmed => 'Un administrateur a validé votre inscription. Votre place est confirmée.',
            RegistrationEmailEvent::Cancelled => 'Un administrateur a annulé votre inscription. Vous ne figurez plus parmi les inscrits à ce tournoi.',
            RegistrationEmailEvent::Registered => match ($this->details['status']) {
                'CONFIRMED' => 'Votre inscription a bien été enregistrée et votre place est confirmée.',
                'PENDING' => 'Votre demande a été enregistrée. Votre place sera confirmée après validation par un administrateur.',
                'WAITLISTED' => 'Le tournoi est complet. Votre inscription a été ajoutée à la liste d’attente.',
                'PENDING_PAYMENT' => 'Votre demande a été enregistrée. Votre place sera confirmée après enregistrement du règlement par l’organisateur.',
            },
        };

        return new Content(text: 'emails.tournament-registration', with: [
            'playerName' => $this->details['playerName'],
            'tournamentName' => $this->details['tournamentName'],
            'tournamentDate' => $this->details['tournamentDate'],
            'status' => $status,
            'explanation' => $message,
        ]);
    }
}
