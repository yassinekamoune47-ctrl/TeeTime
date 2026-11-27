<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class HoleScore extends Model
{
    protected $table = 'hole_scores';

    protected $fillable = [
        'tournament_id',
        'scorecard_id',
        'tournament_scoring_hole_id',
        'strokes',
        'version',
        'recorded_by',
        'updated_by',
    ];

    protected function casts(): array
    {
        return [
            'tournament_id' => 'integer',
            'scorecard_id' => 'integer',
            'tournament_scoring_hole_id' => 'integer',
            'strokes' => 'integer',
            'version' => 'integer',
            'recorded_by' => 'integer',
            'updated_by' => 'integer',
        ];
    }

    public function scorecard(): BelongsTo
    {
        return $this->belongsTo(Scorecard::class, 'scorecard_id', 'id');
    }

    public function tournamentScoringHole(): BelongsTo
    {
        return $this->belongsTo(TournamentScoringHole::class, 'tournament_scoring_hole_id', 'id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by', 'id');
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by', 'id');
    }
}
