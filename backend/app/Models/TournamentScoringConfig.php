<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TournamentScoringConfig extends Model
{
    protected $table = 'tournament_scoring_configs';

    protected $primaryKey = 'tournament_id';

    public $incrementing = false;

    protected $keyType = 'int';

    protected $fillable = [
        'tournament_id',
        'golf_course_id',
        'frozen_at',
    ];

    protected function casts(): array
    {
        return [
            'golf_course_id' => 'integer',
            'frozen_at' => 'datetime',
        ];
    }

    public function tournament(): BelongsTo
    {
        return $this->belongsTo(Tournament::class, 'tournament_id', 'id');
    }

    public function golfCourse(): BelongsTo
    {
        return $this->belongsTo(GolfCourse::class, 'golf_course_id', 'id');
    }

    public function tournamentScoringHoles(): HasMany
    {
        return $this->hasMany(TournamentScoringHole::class, 'tournament_id', 'tournament_id');
    }

    public function scorecards(): HasMany
    {
        return $this->hasMany(Scorecard::class, 'tournament_id', 'tournament_id');
    }
}
