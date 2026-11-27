<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GolfCourseHole extends Model
{
    protected $table = 'golf_course_holes';

    protected $fillable = [
        'golf_course_id',
        'hole_number',
        'par',
    ];

    protected function casts(): array
    {
        return [
            'golf_course_id' => 'integer',
            'hole_number' => 'integer',
            'par' => 'integer',
        ];
    }

    public function golfCourse(): BelongsTo
    {
        return $this->belongsTo(GolfCourse::class, 'golf_course_id', 'id');
    }

    public function tournamentScoringHoles(): HasMany
    {
        return $this->hasMany(TournamentScoringHole::class, 'golf_course_hole_id', 'id');
    }
}
