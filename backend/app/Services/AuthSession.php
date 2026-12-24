<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;

class AuthSession
{
    public function complete(Request $request, User $user): string
    {
        Auth::guard('web')->login($user);
        $token = $user->createToken('auth-token', ['*'], now()->addMinutes(config('sanctum.expiration')));

        if (! $request->hasSession()) {
            return $token->plainTextToken;
        }

        $request->session()->regenerate();
        $request->session()->put('auth.login_token_id', $token->accessToken->getKey());
        $request->session()->put('auth.started_at', now()->timestamp);
        $request->session()->put('password_hash_web', Auth::guard('web')->hashPasswordForCookie($user->getAuthPassword()));
        $request->session()->forget(['auth.mfa_user_id', 'auth.mfa_started_at', 'auth.mfa_attempts', 'auth.google_profile']);
        return $token->plainTextToken;
    }

    public function beginMfa(Request $request, User $user): bool
    {
        Auth::guard('web')->logout();
        if (! $request->hasSession()) {
            return false;
        }

        $request->session()->invalidate();
        $request->session()->regenerateToken();
        $request->session()->put('auth.mfa_user_id', $user->getKey());
        $request->session()->put('auth.mfa_started_at', now()->timestamp);
        $request->session()->put('auth.mfa_attempts', 0);
        return true;
    }
}
