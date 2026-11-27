<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Jobs\SendPasswordRecoveryCode;
use App\Services\PasswordRecovery;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rules\Password;

use function Illuminate\Support\defer;

class PasswordRecoveryController extends Controller
{
    use ApiResponseTrait;

    public function requestCode(Request $request): JsonResponse
    {
        $data = $request->validate(['email' => 'required|email|max:255']);
        $job = new SendPasswordRecoveryCode($data['email'], app()->getLocale());
        if (config('queue.default') === 'sync') {
            // Keep account lookup and email delivery out of the response time.
            defer(fn () => dispatch_sync($job));
        } else {
            dispatch($job);
        }

        return $this->successResponse(null, 'Si un compte correspond à cette adresse, un code sera envoyé.', 202);
    }

    public function verifyCode(Request $request, PasswordRecovery $recovery): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'code' => ['required', 'string', 'regex:/\A[0-9]{6}\z/'],
        ]);
        $token = $recovery->verify($data['email'], $data['code']);

        return $token
            ? $this->successResponse(['token' => $token], 'Code vérifié.')
            : $this->errorResponse('Code incorrect, expiré ou déjà utilisé. Vous pouvez demander un nouveau code.', 422);
    }

    public function reset(Request $request, PasswordRecovery $recovery): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email|max:255',
            'token' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/'],
            'password' => ['bail', 'required', 'string', 'confirmed', Password::min(8), function ($attribute, $value, $fail) {
                if (strlen($value) > 72) {
                    $fail(__('Le mot de passe ne doit pas dépasser 72 octets.'));
                }
            }],
        ]);
        $userId = $recovery->reset($data['email'], $data['token'], $data['password']);
        if ($userId === null) {
            return $this->errorResponse('La vérification a expiré ou a déjà été utilisée. Demandez un nouveau code.', 422);
        }

        if ($request->hasSession() && (int) Auth::guard('web')->id() === $userId) {
            Auth::guard('web')->logoutCurrentDevice();
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return $this->successResponse(null, 'Votre mot de passe a été réinitialisé.');
    }
}
