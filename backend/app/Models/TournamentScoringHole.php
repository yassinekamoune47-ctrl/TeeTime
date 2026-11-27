<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TournamentScoringHole extends Model
{
    protected $table = 'tournament_scoring_holes';

    protected $fillable = [
        'tournament_id',
        'golf_course_id',
        'golf_course_hole_id',
        'hole_number',
        'par_at_event',
    ];

    protected function casts(): array
    {
        return [
            'tournament_id' => 'integer',
            'golf_course_id' => 'integer',
            'golf_course_hole_id' => 'integer',
            'hole_number' => 'integer',
            'par_at_event' => 'integer',
        ];
    }

    public function scoringConfig(): BelongsTo
    {
        return $this->belongsTo(TournamentScoringConfig::class, 'tournament_id', 'tournament_id');
    }

    public function golfCourseHole(): BelongsTo
    {
        return $this->belongsTo(GolfCourseHole::class, 'golf_course_hole_id', 'id');
    }

    public function holeScores(): HasMany
    {
        return $this->hasMany(HoleScore::class, 'tournament_scoring_hole_id', 'id');
    }
}
