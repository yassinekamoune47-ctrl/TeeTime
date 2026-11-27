<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreScoringConfigRequest;
use App\Models\Tournament;
use App\Services\ScoringConfigurationService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;

class TournamentScoringConfigController extends Controller
{
    use ApiResponseTrait;

    public function show(Tournament $tournament, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->show($tournament));
    }

    public function store(StoreScoringConfigRequest $request, Tournament $tournament, ScoringConfigurationService $scoring): JsonResponse
    {
        return $this->successResponse($scoring->configure($tournament, $request->validated(), $request->user()));
    }
}
