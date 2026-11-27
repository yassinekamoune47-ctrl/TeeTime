<?php

namespace App\Models;

use App\Services\RegistrationPayments;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class TournamentRegistration extends Model
{
    protected $table = 'registrations';

    protected $fillable = [
        'tournament_id', 'user_id', 'guest_id', 'status', 'origin', 'handicap_event',
        'category', 'cancelled_at', 'cancelled_by', 'active_key',
        'payment_status', 'payment_amount', 'invited_at',
    ];

    protected function casts(): array
    {
        return [
            'tournament_id' => 'integer',
            'user_id' => 'integer',
            'guest_id' => 'integer',
            'cancelled_by' => 'integer',
            'handicap_event' => 'decimal:1',
            'cancelled_at' => 'datetime',
            'invited_at' => 'datetime',
            'payment_amount' => 'decimal:2',
        ];
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function guest(): BelongsTo
    {
        return $this->belongsTo(Guest::class);
    }

    public function participantName(): string
    {
        $participant = $this->user ?? $this->guest;
        $name = trim(($participant?->first_name ?? '').' '.($participant?->last_name ?? ''));

        return $name !== '' ? $name : ($participant?->name ?? '');
    }

    public function toParticipantDto(): array
    {
        return [
            'id' => (string) $this->id,
            'participantName' => $this->participantName(),
            'handicapEvent' => (float) $this->handicap_event,
            'category' => $this->category,
            'status' => RegistrationPayments::registrationStatus($this),
        ];
    }

    public function toRegistrationDto(User $viewer): array
    {
        $tournament = $this->tournament;
        $active = $viewer->status === 'ACTIVE';
        $admin = $active && $viewer->isAdmin();
        $confirmed = $this->status === 'CONFIRMED';
        $open = $tournament->windowBlockReason() === null;

        return array_merge($this->toParticipantDto(), RegistrationPayments::paymentDto($this), [
            'tournamentId' => (string) $this->tournament_id,
            'userId' => $this->user_id === null ? null : (string) $this->user_id,
            'guestId' => $this->guest_id === null ? null : (string) $this->guest_id,
            'origin' => $this->origin,
            'createdAt' => $this->created_at->toISOString(),
            'cancelledAt' => $this->cancelled_at?->toISOString(),
            'canCancel' => $confirmed && $this->tournament?->status !== Tournament::STATUS_ARCHIVE
                && ($admin || ($active && $viewer->normalizedRole() === User::ROLE_PLAYER && $viewer->id === $this->user_id && $open)),
            'canEditHandicap' => $confirmed && $admin && $open,
            'tournament' => [
                'id' => (string) $tournament->id,
                'name' => $tournament->name,
                'imageUrl' => $tournament->image_url,
                'date' => $tournament->date->toISOString(),
                'location' => $tournament->location,
                'courseName' => $tournament->course_name ?? '',
                'status' => $tournament->status,
                'entryFee' => (float) $tournament->entry_fee,
            ],
        ]);
    }
}
