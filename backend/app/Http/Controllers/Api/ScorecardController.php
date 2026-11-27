<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Tournament;
use App\Services\ScorecardService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ScorecardController extends Controller
{
    use ApiResponseTrait;

    public function index(Request $request, Tournament $tournament, ScorecardService $cards): JsonResponse
    {
        $request->validate(['round' => 'sometimes|integer|between:1,20']);
        $round = $request->integer('round') ?: null;

        return $this->successResponse($cards->cards($tournament, $request->user(), $round));
    }

    public function store(Tournament $tournament, ScorecardService $cards): JsonResponse
    {
        return $this->successResponse($cards->generate($tournament));
    }
}
