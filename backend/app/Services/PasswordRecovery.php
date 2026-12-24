<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Timebox;

class PasswordRecovery
{
    public const MINUTES = 5;

    private const MAX_ATTEMPTS = 5;

    public function issue(string $email): ?array
    {
        return DB::transaction(function () use ($email) {
            $user = $this->lockUser($email);
            if (! $user) {
                return null;
            }

            $previous = $this->tokens()->where('email', $user->email)->first();
            do {
                $code = sprintf('%06d', random_int(0, 999999));
            } while ($previous && ! (bool) $previous->verified
                && Hash::check($this->protectCode($user, $code), $previous->token));
            $this->tokens()->updateOrInsert(['email' => $user->email], [
                'token' => Hash::make($this->protectCode($user, $code)),
                'attempts' => 0,
                'verified' => false,
                'created_at' => now(),
            ]);

            return [$user->email, $code];
        });
    }

    public function verify(string $email, string $code): ?string
    {
        return (new Timebox)->call(fn () => DB::transaction(function () use ($email, $code) {
            $user = $this->lockUser($email);
            $row = $user ? $this->tokens()->where('email', $user->email) : null;
            $challenge = $row?->first();

            if (! $this->isCurrent($challenge) || $challenge->verified || $challenge->attempts >= self::MAX_ATTEMPTS) {
                return null;
            }

            if (! Hash::check($this->protectCode($user, $code), $challenge->token)) {
                $row->increment('attempts');

                return null;
            }

            $grant = bin2hex(random_bytes(32));
            $row->update(['verified' => true, 'token' => hash('sha256', $grant)]);

            return $grant;
        }), 350_000);
    }

    public function reset(string $email, string $grant, string $password): ?int
    {
        return DB::transaction(function () use ($email, $grant, $password) {
            $user = $this->lockUser($email);
            $row = $user ? $this->tokens()->where('email', $user->email) : null;
            $challenge = $row?->first();

            if (! $this->isCurrent($challenge) || ! $challenge->verified
                || ! hash_equals($challenge->token, hash('sha256', $grant))) {
                return null;
            }

            $user->forceFill(['password' => Hash::make($password), 'password_recovered_at' => now()]);
            $user->setRememberToken(bin2hex(random_bytes(30)));
            $user->save();
            $user->tokens()->delete();
            if (config('session.driver') === 'database') {
                DB::connection(config('session.connection'))->table(config('session.table'))
                    ->where('user_id', $user->id)->delete();
            }
            $row->delete();

            return $user->id;
        });
    }

    public function invalidate(string $email): void
    {
        $this->tokens()->where('email', $email)->delete();
    }

    private function lockUser(string $email): ?User
    {
        // Match the email lookup used by login and serialize all changes for this account.
        return User::where('email', $email)->lockForUpdate()->first();
    }

    private function tokens(): \Illuminate\Database\Query\Builder
    {
        return DB::table('password_reset_tokens');
    }

    private function isCurrent(?object $challenge): bool
    {
        return $challenge?->created_at !== null
            && Carbon::parse($challenge->created_at)->addMinutes(self::MINUTES)->isFuture();
    }

    private function protectCode(User $user, string $code): string
    {
        return hash_hmac('sha256', "password-recovery:{$user->id}:{$code}", config('app.key'));
    }
}
