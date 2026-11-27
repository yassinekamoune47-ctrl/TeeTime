<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\LeCercleService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class LeCercleController extends Controller
{
    use ApiResponseTrait;

    public function store(Request $request, LeCercleService $cercle): JsonResponse
    {
        if (! LeCercleService::enabled()) {
            return $this->errorResponse('Les inscriptions au Cercle sont indisponibles.', 404);
        }

        $validated = $request->validate(['email' => 'required|email|max:255']);
        $email = strtolower(trim($validated['email']));
        $user = $request->user('sanctum');

        if ($cercle->isSubscribed($email)) {
            return $this->errorResponse(LeCercleService::ALREADY_SUBSCRIBED, 409);
        }

        if (! $user) {
            return $this->successResponse(null, 'Connectez-vous pour confirmer votre inscription.', 202);
        }

        if (! $user->isActive()) {
            return response()->json([
                'success' => false,
                'publicError' => true,
                'code' => 'ACCOUNT_SUSPENDED',
                'message' => 'Votre compte est suspendu. Veuillez contacter l’assistance.',
            ], 403);
        }

        if (strtolower(trim($user->email)) !== $email) {
            throw ValidationException::withMessages(['email' => 'Utilisez l’adresse e-mail de votre compte.']);
        }

        if (! $cercle->subscribe($user)) {
            return $this->errorResponse(LeCercleService::ALREADY_SUBSCRIBED, 409);
        }

        return $this->successResponse(null, 'Inscription au Cercle confirmée.');
    }
}
