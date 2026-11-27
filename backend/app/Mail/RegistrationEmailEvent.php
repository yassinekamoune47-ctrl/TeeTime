<?php

namespace App\Mail;

enum RegistrationEmailEvent: string
{
    case Registered = 'registered';
    case Confirmed = 'confirmed';
    case Cancelled = 'cancelled';
}
