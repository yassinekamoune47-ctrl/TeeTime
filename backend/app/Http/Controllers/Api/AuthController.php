<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\LeCercleService;
use App\Services\AuthSession;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Laravel\Sanctum\PersonalAccessToken;

class AuthController extends Controller
{
    use ApiResponseTrait;

    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'email' => 'required|email',
            'password' => 'required|string',
        ] + (LeCercleService::enabled() ? ['leCercle' => 'sometimes|boolean'] : []), [
            'email.required' => 'Saisissez votre adresse e-mail.',
            'email.email' => 'Saisissez une adresse e-mail valide.',
            'password.required' => 'Saisissez votre mot de passe.',
            'password.string' => 'Saisissez un mot de passe valide.',
        ]);

        return DB::transaction(fn () => $this->authenticate($request));
    }

    private function authenticate(Request $request): JsonResponse
    {
        // Serialize credential checks and token issuance with password recovery.
        $joinsLeCercle = LeCercleService::enabled() && $request->boolean('leCercle');
        $email = $request->input('email');
        $user = User::where('email', $email)->lockForUpdate()->first();
        if (! $user && $joinsLeCercle) {
            $user = User::whereRaw('LOWER(email) = ?', [strtolower($email)])->lockForUpdate()->first();
        }

        $passwordMatches = false;
        if ($user) {
            try {
                $passwordMatches = Hash::check($request->input('password'), $user->password);
            } catch (\RuntimeException) {
                // Stored value is not a password hash (legacy/plaintext row): reject instead of 500.
                $passwordMatches = false;
            }
        }

        if (! $user || ! $passwordMatches) {
            return $this->errorResponse('Identifiants incorrects.', 401);
        }

        if (! $user->isActive()) {
            return $this->errorResponse('Votre compte est suspendu. Veuillez contacter l’assistance.', 403);
        }

        if ($joinsLeCercle) {
            $cercle = app(LeCercleService::class);
            if ($cercle->isSubscribed($email) || ! $cercle->subscribe($user)) {
                return $this->errorResponse(LeCercleService::ALREADY_SUBSCRIBED, 409);
            }
        }

        if ($user->is_totp_enabled && ! $user->totp_secret) {
            return $this->errorResponse('La configuration MFA de votre compte doit être réinitialisée. Contactez l’assistance.', 403);
        }
        if ($user->is_totp_enabled) {
            if (! app(AuthSession::class)->beginMfa($request, $user)) {
                return $this->errorResponse('La vérification MFA nécessite une session navigateur.', 401);
            }
            return response()->json([
                'success' => true,
                'availableMethods' => ['totp'],
                'message' => 'La vérification à deux facteurs est requise.',
                'data' => null,
            ]);
        }

        $token = app(AuthSession::class)->complete($request, $user);

        return $this->successResponse($user->toUserDto(), 'Connexion réussie.', 200, ['token' => $token]);
    }

    public function signup(Request $request): JsonResponse
    {
        $cercleEnabled = LeCercleService::enabled();
        $joinsLeCercle = $cercleEnabled && $request->boolean('leCercle');
        if ($joinsLeCercle && is_string($request->input('email'))) {
            $request->merge(['email' => strtolower(trim($request->input('email')))]);
        }

        $validated = $request->validate([
            'firstName' => 'required|string|max:100',
            'lastName' => 'required|string|max:100',
            'email' => $joinsLeCercle ? 'required|email|max:255' : 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:6',
            'gender' => 'required|string|in:MALE,FEMALE',
            'countryCallingCode' => ['required', 'string', User::COUNTRY_CALLING_CODE_RULE],
            'phoneNumber' => ['required', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'frmglLicenseNumber' => 'nullable|required_without:currentHandicap|string|max:50',
            'currentHandicap' => array_merge(['nullable', 'required_without:frmglLicenseNumber'], \App\Services\RegistrationService::handicapRules()),
        ] + ($cercleEnabled ? ['leCercle' => 'sometimes|boolean'] : []));

        if ($joinsLeCercle) {
            if (app(LeCercleService::class)->isSubscribed($validated['email'])) {
                return $this->errorResponse(LeCercleService::ALREADY_SUBSCRIBED, 409);
            }

            if (User::whereRaw('LOWER(TRIM(email)) = ?', [$validated['email']])->exists()) {
                throw ValidationException::withMessages(['email' => __('validation.unique', ['attribute' => 'email'])]);
            }
        }

        $user = new User([
            'name' => trim($validated['firstName'] . ' ' . $validated['lastName']),
            'first_name' => $validated['firstName'],
            'last_name' => $validated['lastName'],
            'email' => $validated['email'],
            'password' => $validated['password'],
            'country_calling_code' => $validated['countryCallingCode'],
            'phone_number' => $validated['phoneNumber'],
            'frmgl_license_number' => $validated['frmglLicenseNumber'] ?? null,
            'current_handicap' => $validated['currentHandicap'] ?? null,
            'gender' => $validated['gender'],
            'role' => 'PLAYER',
            'status' => 'ACTIVE',
        ]);

        if ($joinsLeCercle) {
            $user->le_cercle_subscribed_at = now();
        }
        try {
            $user->save();
        } catch (UniqueConstraintViolationException $error) {
            if ($joinsLeCercle && app(LeCercleService::class)->isSubscribed($validated['email'])) {
                return $this->errorResponse(LeCercleService::ALREADY_SUBSCRIBED, 409);
            }
            if ($joinsLeCercle && User::where('email', $validated['email'])->exists()) {
                throw ValidationException::withMessages(['email' => __('validation.unique', ['attribute' => 'email'])]);
            }

            throw $error;
        }

        $token = app(AuthSession::class)->complete($request, $user);

        return $this->successResponse($user->toUserDto(), 'Inscription réussie.', 201, ['token' => $token]);
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Veuillez vous reconnecter.', 401);
        }

        return $this->successResponse($user->toUserDto());
    }

    public function logout(Request $request): JsonResponse
    {
        $user = Auth::guard('sanctum')->user();
        $token = $user?->currentAccessToken();

        if ($token instanceof PersonalAccessToken) {
            $token->delete();
        }

        if ($user && $request->hasSession()) {
            $user->tokens()->whereKey($request->session()->get('auth.login_token_id'))->delete();
        }

        Auth::guard('web')->logout();

        if ($request->hasSession()) {
            $request->session()->invalidate();
            $request->session()->regenerateToken();
        }

        return $this->successResponse(null, 'Vous êtes déconnecté.');
    }

}
