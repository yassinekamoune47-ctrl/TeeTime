<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreHoleScoreRequest;
use App\Http\Requests\UpdateHoleScoreRequest;
use App\Models\Tournament;
use App\Services\ScoreEntryService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;

class HoleScoreController extends Controller
{
    use ApiResponseTrait;

    public function store(StoreHoleScoreRequest $request, Tournament $tournament, string $scorecard, string $hole, ScoreEntryService $scoring): JsonResponse
    {
        $result = $scoring->store($tournament, $scorecard, $hole, $request->integer('strokes'), $request->user());

        return $this->scoreResponse($result, 201);
    }

    public function update(UpdateHoleScoreRequest $request, Tournament $tournament, string $scorecard, string $hole, ScoreEntryService $scoring): JsonResponse
    {
        $result = $scoring->update($tournament, $scorecard, $hole, $request->integer('strokes'), $request->integer('version'), $request->user());

        return $this->scoreResponse($result, 200);
    }

    private function scoreResponse(array $result, int $status): JsonResponse
    {
        if ($result['conflict']) {
            return response()->json([
                'success' => false,
                'publicError' => true,
                'code' => 'SCORE_VERSION_CONFLICT',
                'message' => __('Le score a changé. Vérifiez la valeur actuelle avant de réessayer.'),
                'data' => ['currentScore' => $result['score']],
            ], 409);
        }

        return $this->successResponse($result['score'], statusCode: $status);
    }
}
