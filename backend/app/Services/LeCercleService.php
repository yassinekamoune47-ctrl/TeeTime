<?php

namespace App\Services;

use App\Jobs\SendLeCercleAnnouncement;
use App\Models\Notification;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class LeCercleService
{
    public const ALREADY_SUBSCRIBED = 'Vous êtes déjà inscrit au Cercle avec cette adresse e-mail.';

    public static function enabled(): bool
    {
        return config('features.le_cercle') === true;
    }

    public function isSubscribed(string $email): bool
    {
        return User::whereRaw('LOWER(TRIM(email)) = ?', [strtolower(trim($email))])
            ->whereNotNull('le_cercle_subscribed_at')->exists();
    }

    public function subscribe(User $user): bool
    {
        return self::enabled() && User::whereKey($user->id)->whereNull('le_cercle_subscribed_at')
            ->update(['le_cercle_subscribed_at' => now()]) === 1;
    }

    public function announce(string $type, int $id, string $name): void
    {
        if (! self::enabled()) {
            return;
        }

        [$title, $message, $target] = match ($type) {
            'NEW_CLUB' => ['Nouveau club', 'Découvrez le club « '.$name.' » sur TeeTime.', 'clubId'],
            'NEW_PRODUCT' => ['Nouveau produit', 'Découvrez « '.$name.' » dans la boutique TeeTime.', 'productId'],
            'NEW_TOURNAMENT' => ['Nouveau tournoi', 'Découvrez le tournoi « '.$name.' » sur TeeTime.', 'tournamentId'],
            'NEW_GOLF_COURSE' => ['Nouveau parcours', 'Découvrez le parcours « '.$name.' » sur TeeTime.', 'courseId'],
        };

        DB::transaction(function () use ($type, $id, $title, $message, $target) {
            $notification = Notification::firstOrCreate(
                ['announcement_key' => $type.':'.$id],
                ['title' => $title, 'message' => $message, 'type' => $type, 'data' => [$target => (string) $id]],
            );

            if ($notification->wasRecentlyCreated) {
                $now = now();
                DB::table('user_notifications')->insertUsing(
                    ['user_id', 'notification_id', 'is_read', 'created_at', 'updated_at'],
                    User::query()->where('status', User::STATUS_ACTIVE)->whereNotNull('le_cercle_subscribed_at')
                        ->select('id')->selectRaw('?, ?, ?, ?', [$notification->id, 0, $now, $now]),
                );

                User::query()->whereIn('id', DB::table('user_notifications')
                    ->where('notification_id', $notification->id)->select('user_id'))
                    ->select(['id', 'email', 'le_cercle_subscribed_at'])
                    ->eachById(function (User $user) use ($notification) {
                        SendLeCercleAnnouncement::dispatch(
                            $notification->id,
                            $user->id,
                            $this->subscriptionVersion($user),
                        )->afterCommit();
                    });
            }
        });
    }

    public function subscriptionVersion(User $user): string
    {
        return hash('sha256', $user->email.'|'.$user->getRawOriginal('le_cercle_subscribed_at'));
    }
}
