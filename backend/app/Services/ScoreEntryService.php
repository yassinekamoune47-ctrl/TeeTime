<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\HoleScore;
use App\Models\Tournament;
use App\Models\User;
use App\Policies\ScoringPolicy;
use Illuminate\Support\Facades\DB;

class ScoreEntryService
{
    public function __construct(
        private ScoringConfigurationService $configuration,
        private ScorecardService $cards,
        private ScoringAuditService $audit,
    ) {}

    public function store(Tournament $tournament, string $cardId, string $holeId, int $strokes, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $cardId, $holeId, $strokes, $actor) {
            [$card, $config] = $this->context($tournament, $cardId, $actor);
            $hole = $config->tournamentScoringHoles()->findOrFail($holeId);
            $current = $card->holeScores()->where('tournament_scoring_hole_id', $hole->id)->first();
            if ($current) {
                return ['conflict' => true, 'score' => self::dto($current)];
            }
            $score = $card->holeScores()->create([
                'tournament_id' => $card->tournament_id,
                'tournament_scoring_hole_id' => $hole->id,
                'strokes' => $strokes,
                'version' => 1,
                'recorded_by' => $actor->id,
            ]);
            AuditEvent::record($actor, 'scoring.score_entered', $score, [
                'tournamentId' => $score->tournament_id,
                'after' => ['strokes' => $score->strokes, 'version' => $score->version],
            ]);

            return ['conflict' => false, 'score' => self::dto($score)];
        }, 3);
    }

    public function update(Tournament $tournament, string $cardId, string $holeId, int $strokes, int $version, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $cardId, $holeId, $strokes, $version, $actor) {
            [$card] = $this->context($tournament, $cardId, $actor);
            $score = $card->holeScores()->where('tournament_scoring_hole_id', $holeId)->lockForUpdate()->firstOrFail();
            throw_if($score->version === $version && $version === 4294967295,
                PublicApiException::class, 409, 'La version maximale du score est atteinte.');
            $previousStrokes = $score->strokes;
            $updated = HoleScore::whereKey($score->id)->where('version', $version)->update([
                'strokes' => $strokes,
                'version' => DB::raw('version + 1'),
                'updated_by' => $actor->id,
            ]);
            if ($updated === 0) {
                return ['conflict' => true, 'score' => self::dto($score->refresh())];
            }
            $score->refresh();
            $this->audit->correction($actor, $score, $previousStrokes, $version);

            return ['conflict' => false, 'score' => self::dto($score)];
        }, 3);
    }

    private function context(Tournament $tournament, string $cardId, User $actor): array
    {
        $event = $this->configuration->mutableTournament($tournament);
        $config = $this->configuration->configuration($event);
        $card = $this->cards->eligibleCards($event)->findOrFail($cardId);
        abort_unless(app(ScoringPolicy::class)->allowsCard($event, $actor, $card), 403, 'Cette carte ne fait pas partie de vos groupes.');
        $this->configuration->assertLive($event, $config);

        return [$card, $config];
    }

    public static function dto(HoleScore $score): array
    {
        return [
            'id' => (string) $score->id,
            'scorecardId' => (string) $score->scorecard_id,
            'tournamentScoringHoleId' => (string) $score->tournament_scoring_hole_id,
            'strokes' => $score->strokes,
            'version' => $score->version,
            'recordedBy' => (string) $score->recorded_by,
            'updatedBy' => $score->updated_by === null ? null : (string) $score->updated_by,
        ];
    }
}
