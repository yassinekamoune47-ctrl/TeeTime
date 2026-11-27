<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Notification;
use App\Models\User;
use App\Traits\ApiResponseTrait;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class NotificationController extends Controller
{
    use ApiResponseTrait;

    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $page = max(0, (int) $request->input('page', 0));
        $size = min(50, max(1, (int) $request->input('size', 20)));

        $notifications = $this->inbox($user)
            ->latest('notifications.created_at')->orderByDesc('notifications.id')
            ->skip($page * $size)
            ->take($size)
            ->get()
            ->map(fn (Notification $notification) => $notification->toNotificationDto($user->id, (bool) $notification->recipient_read))
            ->values()
            ->all();

        return $this->successResponse($notifications);
    }

    public function unreadCount(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $count = $user->notifications()->where('is_read', false)->count()
            + $user->sharedNotifications()->whereNull('notifications.user_id')->wherePivot('is_read', false)->count();

        return $this->successResponse($count);
    }

    public function markAsRead(Request $request, string $id): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        $notification = $this->inbox($user)->find($id);

        if (! $notification) {
            return $this->errorResponse('Notification not found', 404);
        }

        if ($notification->user_id === null) {
            $user->userNotifications()->where('notification_id', $notification->id)->update(['is_read' => true]);
        } else {
            $notification->update(['is_read' => true]);
        }

        return $this->successResponse($notification->toNotificationDto($user->id, true), 'Marked as read');
    }

    public function markAllAsRead(Request $request): JsonResponse
    {
        $user = $request->user();

        if (! $user) {
            return $this->errorResponse('Unauthenticated', 401);
        }

        DB::transaction(function () use ($user) {
            $user->notifications()->where('is_read', false)->update(['is_read' => true]);
            $user->userNotifications()->where('is_read', false)->update(['is_read' => true]);
        });

        return $this->successResponse(__('All notifications marked as read'));
    }

    private function inbox(User $user): Builder
    {
        return Notification::query()
            ->leftJoin('user_notifications', function ($join) use ($user) {
                $join->on('user_notifications.notification_id', '=', 'notifications.id')
                    ->where('user_notifications.user_id', $user->id);
            })
            ->where(fn ($query) => $query->where('notifications.user_id', $user->id)
                ->orWhere(fn ($shared) => $shared->whereNull('notifications.user_id')
                    ->whereNotNull('user_notifications.id')))
            ->select('notifications.*')
            ->selectRaw('CASE WHEN notifications.user_id IS NULL THEN user_notifications.is_read ELSE notifications.is_read END AS recipient_read');
    }
}
