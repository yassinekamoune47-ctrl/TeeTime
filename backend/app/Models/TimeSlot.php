<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class TimeSlot extends Model
{
    public const OCCUPYING_STATUSES = ['PENDING', 'CONFIRMED', 'ACCEPTED'];

    protected $fillable = [
        'golf_course_id',
        'start_time',
        'end_time',
        'status',
        'max_players',
        'is_draft',
    ];

    protected function casts(): array
    {
        return [
            'start_time' => 'datetime',
            'end_time' => 'datetime',
            'max_players' => 'integer',
            'is_draft' => 'boolean',
        ];
    }

    public function golfCourse(): BelongsTo
    {
        return $this->belongsTo(GolfCourse::class);
    }

    public function reservations(): HasMany
    {
        return $this->hasMany(Reservation::class);
    }

    public function getBookedPlayersCountAttribute(): int
    {
        if (array_key_exists('occupied_seats_sum', $this->attributes)) {
            return (int) $this->attributes['occupied_seats_sum'];
        }

        return (int) $this->reservations()
            ->whereIn('status', self::OCCUPYING_STATUSES)
            ->sum('number_of_players');
    }


    public function scopePublished(Builder $query): Builder
    {
        return $query->where('is_draft', false);
    }


    public function scopeWithBookedPlayers(Builder $query): Builder
    {
        return $query->withSum([
            'reservations as occupied_seats_sum' => fn (Builder $reservations) => $reservations
                ->whereIn('status', self::OCCUPYING_STATUSES),
        ], 'number_of_players');
    }
}
