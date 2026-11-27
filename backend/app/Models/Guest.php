<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Guest extends Model
{
    protected $fillable = ['first_name', 'last_name', 'gender', 'current_handicap', 'email', 'phone_number', 'archived_at'];

    protected function casts(): array
    {
        return ['current_handicap' => 'decimal:1', 'archived_at' => 'datetime'];
    }

    public function toGuestDto(): array
    {
        return [
            'id' => (string) $this->id,
            'firstName' => $this->first_name,
            'lastName' => $this->last_name,
            'gender' => $this->gender,
            'currentHandicap' => (float) $this->current_handicap,
            'email' => $this->email,
            'phoneNumber' => $this->phone_number,
            'archivedAt' => $this->archived_at?->toISOString(),
            'mergedIntoPlayerId' => $this->merged_into_user_id === null ? null : (string) $this->merged_into_user_id,
            'active' => $this->archived_at === null,
        ];
    }
}
