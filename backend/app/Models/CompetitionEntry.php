<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CompetitionEntry extends Model
{
    protected $fillable = ['user_id', 'reference', 'status', 'handicap', 'category'];

    protected function casts(): array
    {
        return ['handicap' => 'decimal:1'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class);
    }

    public function toEntryDto(): array
    {
        return [
            'id' => (string) $this->id,
            'reference' => $this->reference,
            'status' => $this->status,
            'handicap' => (float) $this->handicap,
            'category' => $this->category,
            'name' => $this->user?->name,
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
