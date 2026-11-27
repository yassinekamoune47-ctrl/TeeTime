<?php

namespace App\Services;

use App\Models\AuditEvent;
use App\Models\HoleScore;
use App\Models\Tournament;
use App\Models\User;

class ScoringAuditService
{
    public const CONFIGURED = 'scoring.configured';

    public const FROZEN = 'scoring.frozen';

    public const LOCKED = 'scoring.locked';

    public const PUBLISHED = 'scoring.published';

    public const REOPENED = 'scoring.reopened';

    public function latestLifecycle(Tournament $tournament): ?AuditEvent
    {
        return AuditEvent::where('subject_type', $tournament->getTable())
            ->where('subject_id', (string) $tournament->getKey())
            ->whereIn('action', [self::LOCKED, self::PUBLISHED, self::REOPENED])
            ->latest('id')->first();
    }

    public function lifecycle(User $actor, Tournament $tournament, string $action, array $metadata = []): void
    {
        AuditEvent::record($actor, $action, $tournament, $metadata);
    }

    public function correction(User $actor, HoleScore $score, int $previousStrokes, int $previousVersion): void
    {
        AuditEvent::record($actor, 'scoring.score_corrected', $score, [
            'tournamentId' => $score->tournament_id,
            'before' => ['strokes' => $previousStrokes, 'version' => $previousVersion],
            'after' => ['strokes' => $score->strokes, 'version' => $score->version],
        ]);
    }
}
