<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RegistrationEmailDelivery extends Model
{
    protected $fillable = ['audit_event_id', 'entry_id', 'payload'];

    protected $hidden = ['payload'];

    protected function casts(): array
    {
        return ['payload' => 'encrypted:array'];
    }
}
