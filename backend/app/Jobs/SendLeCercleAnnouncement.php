<?php

namespace App\Jobs;

use App\Mail\LeCercleAnnouncement;
use App\Models\Notification;
use App\Models\User;
use App\Services\LeCercleService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;

class SendLeCercleAnnouncement implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public array $backoff = [60, 300];

    public function __construct(
        public readonly int $notificationId,
        public readonly int $userId,
        public readonly string $subscriptionVersion,
    ) {}

    public function handle(LeCercleService $cercle): void
    {
        if (! LeCercleService::enabled()) {
            return;
        }

        $user = User::find($this->userId);
        if (! $user || $user->status !== User::STATUS_ACTIVE || ! $user->le_cercle_subscribed_at
            || ! hash_equals($this->subscriptionVersion, $cercle->subscriptionVersion($user))) {
            return;
        }

        $notification = Notification::find($this->notificationId);
        if (! $notification) {
            return;
        }

        $url = URL::signedRoute('le-cercle.unsubscribe', [
            'user' => $user->id,
            'version' => $this->subscriptionVersion,
        ]);

        Mail::to($user->email)->send(new LeCercleAnnouncement($notification->title, $notification->message, $url));
    }
}
