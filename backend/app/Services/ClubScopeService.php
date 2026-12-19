<?php

namespace App\Services;

use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * Single source of truth for club ownership checks.
 *
 * A manager only ever operates on the club stored in clubs.owner_id. Admins
 * keep the global scope and may pass an explicit clubId filter. Every manager
 * workspace controller/service funnels its access decision through here so a
 * UI change can never widen a manager's data scope.
 */
class ClubScopeService
{
    public function isAdmin(?User $user): bool
    {
        return $user?->isAdmin() === true && $user->isActive();
    }

    public function isManager(?User $user): bool
    {
        return $user !== null
            && $user->isActive()
            && $user->normalizedRole() === User::ROLE_MANAGER;
    }

    public function managedClub(?User $user): ?Club
    {
        return $this->isManager($user) ? $user->managedClub : null;
    }

    public function requireManagerOrAdmin(?User $user): ?Club
    {
        abort_unless($user !== null && ($this->isAdmin($user) || $this->isManager($user)), 403);

        return $this->managedClub($user);
    }

    /** @param Club|int|null $club */
    public function assertClubAccessible(?User $user, $club): void
    {
        if ($this->isAdmin($user)) {
            return;
        }

        $clubId = $club instanceof Club ? (int) $club->id : (int) $club;
        $managed = $this->managedClub($user);
        abort_unless($managed !== null && (int) $managed->id === $clubId, 404, 'Ressource introuvable.');
    }

    public function assertCourseAccessible(?User $user, int $courseId): GolfCourse
    {
        $course = GolfCourse::whereKey($courseId)->firstOrFail();
        if ($this->isAdmin($user)) {
            return $course;
        }

        $managed = $this->managedClub($user);
        abort_unless($managed !== null && (int) $course->club_id === (int) $managed->id, 404, 'Ressource introuvable.');

        return $course;
    }

    /**
     * Force a manager query to its own club. Admins may optionally filter by
     * clubId; a manager-supplied clubId is always replaced by its own club.
     */
    public function scopeQuery(Builder $query, ?User $user, ?int $requestedClubId = null, string $column = 'club_id'): Builder
    {
        $managed = $this->requireManagerOrAdmin($user);
        if ($managed !== null) {
            return $query->where($column, $managed->id);
        }
        if ($requestedClubId !== null) {
            $query->where($column, $requestedClubId);
        }

        return $query;
    }
}
