<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuthSession;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use PragmaRX\Google2FA\Google2FA;

class MfaController extends Controller
{
    use ApiResponseTrait;

    public function setup(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if ($user->is_totp_enabled) {
            return $this->errorResponse('La double authentification est déjà activée.', 409);
        }

        $secret = (new Google2FA())->generateSecretKey();
        $user->pending_totp_secret = $secret;
        $user->save();

        $issuer = (string) config('app.name', 'Teepal');
        $otpauthUrl = (new Google2FA())->getQRCodeUrl($issuer, $user->email, $secret);

        return $this->successResponse([
            'secret' => $secret,
            'otpauthUrl' => $otpauthUrl,
        ], 'Scannez le QR code ou saisissez la clé dans votre application TOTP, puis confirmez le code.');
    }

    public function pendingSetup(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        if (! $user->pending_totp_secret || $user->is_totp_enabled) {
            return $this->errorResponse('Aucune configuration MFA en attente.', 404);
        }

        $url = (new Google2FA())->getQRCodeUrl((string) config('app.name', 'Teepal'), $user->email, $user->pending_totp_secret);
        return $this->successResponse(['secret' => $user->pending_totp_secret, 'otpauthUrl' => $url]);
    }

    public function confirm(Request $request): JsonResponse
    {
        $validated = $request->validate(['code' => ['required', 'digits:6']]);
        /** @var User $user */
        $user = $request->user();
        $secret = $user->pending_totp_secret;
        if (! $secret || ! (new Google2FA())->verifyKey($secret, $validated['code'])) {
            return $this->errorResponse('Le code est incorrect ou expiré.', 422);
        }

        $user->totp_secret = $secret;
        $user->pending_totp_secret = null;
        $user->is_totp_enabled = true;
        $user->save();

        return $this->successResponse($user->toUserDto(), 'La double authentification est activée.');
    }

    public function verifyLogin(Request $request): JsonResponse
    {
        $validated = $request->validate(['code' => ['required', 'digits:6']]);
        if (! $request->hasSession()) {
            return $this->errorResponse('La session de vérification a expiré. Reconnectez-vous.', 401);
        }
        $session = $request->session();
        $userId = $session->get('auth.mfa_user_id');
        $startedAt = (int) $session->get('auth.mfa_started_at', 0);
        $attempts = (int) $session->get('auth.mfa_attempts', 0);

        if (! $userId || now()->timestamp - $startedAt > 300) {
            $session->forget(['auth.mfa_user_id', 'auth.mfa_started_at', 'auth.mfa_attempts']);
            return $this->errorResponse('La vérification a expiré. Reconnectez-vous.', 401);
        }
        if ($attempts >= 5) {
            $session->invalidate();
            $session->regenerateToken();
            return $this->errorResponse('Trop de codes incorrects. Recommencez la connexion.', 429);
        }

        $user = User::query()->find($userId);
        if (! $user || ! $user->isActive() || ! $user->is_totp_enabled || ! $user->totp_secret) {
            $session->invalidate();
            $session->regenerateToken();
            return $this->errorResponse('La vérification a expiré. Reconnectez-vous.', 401);
        }

        if (! (new Google2FA())->verifyKey($user->totp_secret, $validated['code'])) {
            $session->increment('auth.mfa_attempts');
            return $this->errorResponse('Le code est incorrect ou expiré.', 422);
        }

        $token = app(AuthSession::class)->complete($request, $user);
        return $this->successResponse($user->toUserDto(), 'Code accepté.', 200, ['token' => $token]);
    }

    public function disable(Request $request): JsonResponse
    {
        $validated = $request->validate(['code' => ['required', 'digits:6']]);
        /** @var User $user */
        $user = $request->user();
        if (! $user->totp_secret || ! (new Google2FA())->verifyKey($user->totp_secret, $validated['code'])) {
            return $this->errorResponse('Le code est incorrect ou expiré.', 422);
        }

        $user->is_totp_enabled = false;
        $user->totp_secret = null;
        $user->pending_totp_secret = null;
        $user->save();
        return $this->successResponse($user->toUserDto(), 'La double authentification est désactivée.');
    }
}
