<?php

namespace App\Models;

use App\Services\RegistrationPayments;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CompetitionEntry extends Model
{
    protected $fillable = ['user_id', 'guest_id', 'reference', 'status', 'handicap', 'category', 'payment_status', 'payment_amount', 'invited_at'];

    protected function casts(): array
    {
        return ['handicap' => 'decimal:1', 'payment_amount' => 'decimal:2', 'invited_at' => 'datetime'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function guest(): BelongsTo
    {
        return $this->belongsTo(Guest::class);
    }

    public function participant(): User|Guest|null
    {
        return $this->user ?? $this->guest;
    }

    public function scorecards(): HasMany
    {
        return $this->hasMany(Scorecard::class);
    }

    public function scopeNotCancelled(Builder $query): Builder
    {
        return $query->where('status', '<>', 'CANCELLED');
    }

    public function participantName(): string
    {
        return $this->user?->name ?? trim(($this->guest?->first_name ?? '').' '.($this->guest?->last_name ?? ''));
    }

    public function toEntryDto(): array
    {
        return RegistrationPayments::paymentDto($this) + [
            'id' => (string) $this->id,
            'reference' => $this->reference,
            'status' => RegistrationPayments::registrationStatus($this),
            'decisionStatus' => $this->status,
            'handicap' => (float) $this->handicap,
            'category' => $this->category,
            'name' => $this->participantName(),
            'tournamentId' => (string) $this->tournament_id,
            'tournamentName' => $this->tournament?->name,
            'date' => $this->tournament?->date?->toISOString(),
            'imageUrl' => $this->tournament?->image_url,
            'location' => $this->tournament?->location,
            'courseName' => $this->tournament?->course_name,
            'createdAt' => $this->created_at?->toISOString(),
            'competitionState' => $this->tournament?->competition_state,
        ];
    }
}
