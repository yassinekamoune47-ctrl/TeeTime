<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Tournament;
use App\Services\LeaderboardService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LiveLeaderboardController extends Controller
{
    use ApiResponseTrait;

    public function show(Request $request, Tournament $tournament, LeaderboardService $leaderboard): JsonResponse
    {
        return $this->successResponse($leaderboard->show($tournament, $request->user('sanctum')));
    }

    public function admin(Request $request, Tournament $tournament, LeaderboardService $leaderboard): JsonResponse
    {
        $request->validate(['round' => 'sometimes|integer|between:1,20']);
        $round = $request->integer('round') ?: null;

        return $this->successResponse($leaderboard->show($tournament, $request->user(), administrative: true, round: $round));
    }
}
