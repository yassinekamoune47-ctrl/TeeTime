<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Services\AuthSession;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;
use Throwable;

class GoogleAuthController extends Controller
{
    use ApiResponseTrait;

    public function redirect()
    {
        return Socialite::driver('google')->scopes(['openid', 'email', 'profile'])->redirect();
    }

    public function callback(Request $request)
    {
        $frontend = rtrim((string) env('FRONTEND_URL', 'http://localhost:5173'), '/');

        try {
            $google = Socialite::driver('google')->user();
        } catch (Throwable) {
            return redirect($frontend.'/login?google=error');
        }

        $raw = $google->getRaw();
        $email = strtolower(trim((string) $google->getEmail()));
        if (! $google->getId() || ! filter_var($email, FILTER_VALIDATE_EMAIL) || ($raw['email_verified'] ?? false) !== true) {
            return redirect($frontend.'/login?google=unverified');
        }

        try {
            $user = DB::transaction(function () use ($google, $email): ?User {
                $user = User::query()->where('google_id', $google->getId())->lockForUpdate()->first();
                if (! $user) {
                    $user = User::query()->whereRaw('LOWER(TRIM(email)) = ?', [$email])->lockForUpdate()->first();
                    if ($user) {
                        $user->google_id = $google->getId();
                        $user->email_verified_at ??= now();
                        $user->save();
                    }
                }
                return $user;
            });
        } catch (UniqueConstraintViolationException) {
            return redirect($frontend.'/login?google=error');
        }

        if ($user) {
            if (! $user->isActive()) {
                return redirect($frontend.'/login?google=suspended');
            }
            if ($user->is_totp_enabled && ! $user->totp_secret) {
                return redirect($frontend.'/login?google=mfa-reset');
            }
            if ($user->is_totp_enabled) {
                if (! app(AuthSession::class)->beginMfa($request, $user)) {
                    return redirect($frontend.'/login?google=error');
                }
                return redirect($frontend.'/mfa-verification?google=mfa');
            }
            app(AuthSession::class)->complete($request, $user);
            return redirect($frontend.'/auth/callback');
        }

        $request->session()->put('auth.google_profile', [
            'google_id' => (string) $google->getId(),
            'email' => $email,
            'first_name' => trim((string) ($raw['given_name'] ?? '')),
            'last_name' => trim((string) ($raw['family_name'] ?? '')),
            'avatar_url' => $google->getAvatar(),
        ]);

        return redirect($frontend.'/complete-google-profile');
    }

    public function finalizeProfile(Request $request): JsonResponse
    {
        $profile = $request->session()->get('auth.google_profile');
        if (! is_array($profile) || empty($profile['google_id']) || empty($profile['email'])) {
            return $this->errorResponse('La vérification Google a expiré. Recommencez la connexion.', 401);
        }

        $validated = $request->validate([
            'firstName' => ['required', 'string', 'max:100'],
            'lastName' => ['required', 'string', 'max:100'],
            'gender' => ['required', 'string', 'in:MALE,FEMALE'],
            'countryCallingCode' => ['required', 'string', User::COUNTRY_CALLING_CODE_RULE],
            'phoneNumber' => ['required', 'string', 'max:50', User::PHONE_NUMBER_RULE],
            'frmglLicenseNumber' => 'nullable|required_without:currentHandicap|string|max:50',
            'currentHandicap' => array_merge(['nullable', 'required_without:frmglLicenseNumber'], \App\Services\RegistrationService::handicapRules()),
        ]);

        try {
            $user = DB::transaction(function () use ($profile, $validated): User {
                $existing = User::query()->where('google_id', $profile['google_id'])->orWhereRaw('LOWER(TRIM(email)) = ?', [$profile['email']])->lockForUpdate()->first();
                if ($existing) {
                    return $existing;
                }

                return User::query()->create([
                    'name' => trim($validated['firstName'].' '.$validated['lastName']),
                    'first_name' => trim($validated['firstName']),
                    'last_name' => trim($validated['lastName']),
                    'email' => $profile['email'],
                    'email_verified_at' => now(),
                    'password' => Str::random(64),
                    'google_id' => $profile['google_id'],
                    'avatar_url' => $profile['avatar_url'],
                    'gender' => $validated['gender'],
                    'country_calling_code' => $validated['countryCallingCode'],
                    'phone_number' => $validated['phoneNumber'],
                    'frmgl_license_number' => $validated['frmglLicenseNumber'] ?? null,
                    'current_handicap' => $validated['currentHandicap'] ?? null,
                    'role' => User::ROLE_PLAYER,
                    'status' => User::STATUS_ACTIVE,
                ]);
            });
        } catch (UniqueConstraintViolationException) {
            return $this->errorResponse('Un compte utilisant cette identité existe déjà. Recommencez la connexion.', 409);
        }

        if (! $user->isActive()) {
            return $this->errorResponse('Votre compte est suspendu. Veuillez contacter l’assistance.', 403);
        }
        if ($user->google_id !== $profile['google_id']) {
            return $this->errorResponse('Cette adresse e-mail est déjà utilisée. Connectez-vous à votre compte puis associez Google depuis votre profil.', 409);
        }
        if ($user->is_totp_enabled && ! $user->totp_secret) {
            return $this->errorResponse('La configuration MFA de votre compte doit être réinitialisée. Contactez l’assistance.', 403);
        }
        if ($user->is_totp_enabled) {
            if (! app(AuthSession::class)->beginMfa($request, $user)) {
                return $this->errorResponse('La vérification MFA nécessite une session navigateur.', 401);
            }
            return $this->successResponse(null, 'La vérification à deux facteurs est requise.', 200, ['availableMethods' => ['totp']]);
        }

        app(AuthSession::class)->complete($request, $user);
        return $this->successResponse($user->toUserDto(), 'Profil terminé.');
    }
}
