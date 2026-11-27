<?php

namespace App\Policies;

use App\Models\Scorecard;
use App\Models\Tournament;
use App\Models\User;

class ScoringPolicy
{
    public function manage(User $user): bool
    {
        return $user->isActive() && $user->isAdmin();
    }

    public function enterScores(User $user): bool
    {
        return $this->manage($user) || ($user->isActive() && $user->normalizedRole() === User::ROLE_SCOREKEEPER);
    }

    public function groups(Tournament $event, User $user): array
    {
        if (! $user->isActive() || $user->normalizedRole() !== User::ROLE_SCOREKEEPER) {
            return [];
        }

        return array_values(array_filter($event->competition_groups ?? [], fn ($group) =>
            isset($group['groupId'], $group['round']) && (string) ($group['scorekeeperUserId'] ?? '') === (string) $user->id
        ));
    }

    public function allowsCard(Tournament $event, User $user, Scorecard $card): bool
    {
        return $this->manage($user) || collect($this->groups($event, $user))->contains(fn ($group) =>
            $card->competition_entry_id !== null && (int) $group['round'] === (int) $card->round
            && in_array((int) $card->competition_entry_id, array_map('intval', $group['entryIds']), true)
        );
    }
}
