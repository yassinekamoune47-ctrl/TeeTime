<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Scorecard extends Model
{
    protected $table = 'scorecards';

    protected $fillable = [
        'tournament_id',
        'registration_id',
        'competition_entry_id',
        'round',
    ];

    protected function casts(): array
    {
        return [
            'tournament_id' => 'integer',
            'registration_id' => 'integer',
            'competition_entry_id' => 'integer',
            'round' => 'integer',
        ];
    }

    public function scoringConfig(): BelongsTo
    {
        return $this->belongsTo(TournamentScoringConfig::class, 'tournament_id', 'tournament_id');
    }

    public function registration(): BelongsTo
    {
        return $this->belongsTo(TournamentRegistration::class, 'registration_id', 'id');
    }

    public function holeScores(): HasMany
    {
        return $this->hasMany(HoleScore::class, 'scorecard_id', 'id');
    }

    public function competitionEntry(): BelongsTo
    {
        return $this->belongsTo(CompetitionEntry::class);
    }
}
