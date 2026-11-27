<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\SessionPolicy;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Laravel\Sanctum\PersonalAccessToken;

class SessionController extends Controller
{
    use ApiResponseTrait;

    public function status(Request $request, SessionPolicy $policy): JsonResponse
    {
        $token = $request->user()->currentAccessToken();
        $deadline = $token instanceof PersonalAccessToken
            ? $policy->tokenDeadline($token)
            : ($request->hasSession() ? $policy->cookieDeadline($request) : now()->timestamp + $policy->idleMinutes() * 60);

        return $this->successResponse([
            'expiresAt' => $deadline * 1000,
            'serverTime' => now()->getTimestampMs(),
        ]);
    }

    public function activity(Request $request, SessionPolicy $policy): JsonResponse
    {
        if ($request->hasSession() && ! ($request->user()->currentAccessToken() instanceof PersonalAccessToken)) {
            $policy->touchCookie($request);
        }

        return $this->status($request, $policy);
    }

    public function settings(Request $request, SessionPolicy $policy): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);

        return $this->successResponse([
            'idleMinutes' => $policy->idleMinutes(),
            'defaultMinutes' => config('session_policy.idle_minutes'),
            'maximumMinutes' => config('session_policy.maximum_idle_minutes'),
        ]);
    }

    public function updateSettings(Request $request, SessionPolicy $policy): JsonResponse
    {
        abort_unless($request->user()->isAdmin(), 403);
        $data = $request->validate(['idleMinutes' => 'required|integer|min:1|max:'.config('session_policy.maximum_idle_minutes')]);
        $policy->updateIdleMinutes((int) $data['idleMinutes']);

        return $this->settings($request, $policy);
    }
}
