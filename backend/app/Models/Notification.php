<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Notification extends Model
{
    protected $fillable = [
        'user_id',
        'title',
        'message',
        'type',
        'data',
        'is_read',
        'announcement_key',
    ];

    protected function casts(): array
    {
        return [
            'is_read' => 'boolean',
            'data' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function userNotifications(): HasMany
    {
        return $this->hasMany(UserNotification::class);
    }

    public function recipients(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'user_notifications')
            ->withPivot('is_read')->withTimestamps();
    }

    public function toNotificationDto(?int $recipientId = null, ?bool $recipientRead = null): array
    {
        return [
            'id' => (string) $this->id,
            'userId' => (string) ($recipientId ?? $this->user_id),
            'title' => $this->title,
            'message' => $this->message,
            'type' => $this->type ?? 'INFO',
            'isRead' => $recipientRead ?? (bool) $this->is_read,
            'data' => $this->data ?? null,
            'createdAt' => $this->created_at ? $this->created_at->toISOString() : '',
        ];
    }
}
