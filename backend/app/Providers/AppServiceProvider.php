<?php

namespace App\Providers;

use App\Policies\ScoringPolicy;
use App\Services\SessionPolicy;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Gate::define('manage-scoring', [ScoringPolicy::class, 'manage']);
        Gate::define('enter-scores', [ScoringPolicy::class, 'enterScores']);

        Sanctum::authenticateAccessTokensUsing(function (PersonalAccessToken $token, bool $valid): bool {
            if ($valid && app(SessionPolicy::class)->tokenDeadline($token) > now()->timestamp) {
                return true;
            }

            // Keep Sanctum's absolute expiry and revoke an idle token permanently.
            if ($valid) {
                $token->delete();
            }
            request()->attributes->set('auth.session_expired', true);

            return false;
        });

        RateLimiter::for('apex-password-request', function (Request $request) {
            $email = $request->input('email');
            $key = hash('sha256', is_string($email) ? strtolower(trim($email)) : '');

            return [
                Limit::perMinute(10)->by('password-request-ip:'.$request->ip()),
                Limit::perMinute(1)->by('password-request-minute:'.$key),
                Limit::perHour(5)->by('password-request-hour:'.$key),
            ];
        });
        RateLimiter::for('apex-password-confirm', fn (Request $request) =>
            Limit::perMinute(30)->by('password-confirm-ip:'.$request->ip()));

        \Illuminate\Support\Facades\RateLimiter::for('apex-login', function (\Illuminate\Http\Request $request) {
            $email = $request->input('email');
            $email = is_string($email) ? strtolower(trim($email)) : '';

            return [
                \Illuminate\Cache\RateLimiting\Limit::perMinute(30)->by('login-ip:'.$request->ip()),
                \Illuminate\Cache\RateLimiting\Limit::perMinute(5)->by('login:'.$request->ip().':'.hash('sha256', $email)),
            ];
        });
        \Illuminate\Support\Facades\RateLimiter::for('apex-signup', fn (\Illuminate\Http\Request $request) =>
            \Illuminate\Cache\RateLimiting\Limit::perMinute(10)->by('signup:'.$request->ip()));
        \Illuminate\Support\Facades\RateLimiter::for('apex-registration', fn (\Illuminate\Http\Request $request) =>
            \Illuminate\Cache\RateLimiting\Limit::perMinute(30)->by('registration:'.($request->user()?->id ?? $request->ip())));
    }
}
