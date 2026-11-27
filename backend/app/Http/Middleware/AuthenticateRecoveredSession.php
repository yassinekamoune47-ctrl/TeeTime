<?php

namespace App\Http\Middleware;

use App\Services\SessionPolicy;
use Closure;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Request;
use Laravel\Sanctum\Http\Middleware\AuthenticateSession;
use Symfony\Component\HttpFoundation\Response;

class AuthenticateRecoveredSession extends AuthenticateSession
{
    public function handle(Request $request, Closure $next): Response
    {
        // A legacy session without a password hash cannot be tied to a post-reset login.
        $guard = $this->auth->guard('web');
        if ($request->hasSession() && $guard->user()?->password_recovered_at
            && ! $request->session()->has('password_hash_web')) {
            $guard->logoutCurrentDevice();
            $request->session()->invalidate();

            throw new AuthenticationException('Unauthenticated.', ['web', 'sanctum']);
        }

        return parent::handle($request, function (Request $request) use ($guard, $next) {
            $user = $request->hasSession() ? $guard->user() : null;
            if (! $user || app(SessionPolicy::class)->cookieDeadline($request) > now()->timestamp) {
                return $next($request);
            }

            $tokenId = $request->session()->get('auth.login_token_id');
            if ($tokenId !== null) {
                $user->tokens()->whereKey($tokenId)->delete();
            }
            $guard->logoutCurrentDevice();
            $request->session()->invalidate();
            $request->session()->regenerateToken();

            if ($request->is('api/login', 'api/auth/sign-up', 'api/auth/logout', 'api/auth/password/*')) {
                return $next($request);
            }

            $request->attributes->set('auth.session_expired', true);
            throw new AuthenticationException('Unauthenticated.', ['web', 'sanctum']);
        });
    }
}
