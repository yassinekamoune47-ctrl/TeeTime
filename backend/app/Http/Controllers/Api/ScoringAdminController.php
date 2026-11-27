<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\PublishScoringRequest;
use App\Models\Tournament;
use App\Services\LeaderboardService;
use App\Services\ScoringConfigurationService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ScoringAdminController extends Controller
{
    use ApiResponseTrait;

    public function freeze(Request $request, Tournament $tournament, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->freeze($tournament, $request->user()));
    }

    public function lock(Request $request, Tournament $tournament, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->lock($tournament, $request->user()));
    }

    public function publish(PublishScoringRequest $request, Tournament $tournament, LeaderboardService $leaderboard): JsonResponse
    {
        return $this->successResponse($leaderboard->publish($tournament, $request->user(), $request->validated('note')));
    }

    public function reopen(Request $request, Tournament $tournament, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->reopen($tournament, $request->user()));
    }
}
