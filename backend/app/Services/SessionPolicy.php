<?php

namespace App\Services;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\PersonalAccessToken;

class SessionPolicy
{
    private const SETTING = 'session_idle_minutes';

    public function idleMinutes(): int
    {
        return (int) (DB::table('application_settings')->where('key', self::SETTING)->value('value')
            ?? config('session_policy.idle_minutes'));
    }

    public function updateIdleMinutes(int $minutes): void
    {
        DB::table('application_settings')->upsert(
            [['key' => self::SETTING, 'value' => $minutes]], ['key'], ['value'],
        );
    }

    public function cookieDeadline(Request $request): int
    {
        $session = $request->session();
        if (! $session->has('auth.started_at')) {
            // Migrate cookies issued before idle tracking using the stored server activity.
            $legacyActivity = config('session.driver') === 'database'
                ? DB::connection(config('session.connection'))->table(config('session.table'))
                    ->where('id', $session->getId())->value('last_activity')
                : null;
            $session->put('auth.started_at', (int) ($legacyActivity ?? now()->timestamp));
        }

        return max($session->get('auth.started_at'), (int) Cache::get($this->activityKey($request)))
            + $this->idleMinutes() * 60;
    }

    public function touchCookie(Request $request): void
    {
        $key = $this->activityKey($request);
        Cache::lock($key.':lock', 5)->block(3, function () use ($key, $request) {
            // Recheck inside the lock so a delayed request cannot revive an expired session.
            if ($this->cookieDeadline($request) <= now()->timestamp) {
                $request->attributes->set('auth.session_expired', true);
                abort(401, 'Session expired');
            }

            Cache::put($key, now()->timestamp, now()->addMinutes(config('session_policy.maximum_idle_minutes') + 1));
        });
    }

    public function tokenDeadline(PersonalAccessToken $token): int
    {
        return min(
            ($token->last_used_at ?? $token->created_at)->timestamp + $this->idleMinutes() * 60,
            $token->created_at->timestamp + config('sanctum.expiration') * 60,
            $token->expires_at?->timestamp ?? PHP_INT_MAX,
        );
    }

    private function activityKey(Request $request): string
    {
        return 'session-activity:'.hash('sha256', $request->session()->getId());
    }
}
