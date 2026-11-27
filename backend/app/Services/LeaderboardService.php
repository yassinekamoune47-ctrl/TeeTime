<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\Scorecard;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class LeaderboardService
{
    public function __construct(
        private ScoringConfigurationService $configuration,
        private ScorecardService $cards,
        private ScoringAuditService $audit,
    ) {}

    public function show(Tournament $tournament, ?User $viewer, bool $administrative = false, ?int $round = null): array
    {
        abort_if($administrative && (! $viewer?->isAdmin() || ! $viewer->isActive()), 403);
        return DB::transaction(function () use ($tournament, $viewer, $administrative, $round) {
            $events = $administrative ? Tournament::query() : Tournament::publicCatalog();
            $event = $events->sharedLock()->findOrFail($tournament->getKey());
            $this->configuration->assertSupported($event);
            $config = $this->configuration->configuration($event);
            $lifecycle = $this->audit->latestLifecycle($event);
            $state = $this->configuration->state($config, $lifecycle?->action);
            $series = match ($state) {
                'OFFICIAL' => $lifecycle->metadata['series'],
                'DRAFT' => ['FIRST_SERIES' => [], 'SECOND_SERIES' => []],
                default => $this->standings($event, $round),
            };
            $viewerId = $viewer?->isActive() ? (string) $viewer->id : null;
            foreach ($series as &$rows) {
                if ($round !== null && $state === 'OFFICIAL') {
                    $rows = array_values(array_filter($rows, fn ($row) => ($row['round'] ?? null) === $round));
                }
                foreach ($rows as &$row) {
                    $row['isViewer'] = $viewerId !== null && $viewerId === $row['userId'];
                    unset($row['userId'], $row['lastName']);
                }
                unset($row);
            }
            unset($rows);

            return [
                'tournamentId' => (string) $event->id,
                'state' => $state,
                'label' => match ($state) {
                    'OFFICIAL' => 'RÉSULTATS OFFICIELS',
                    'DRAFT' => 'SCORING À VENIR',
                    'LOCKED' => 'SCORES VERROUILLÉS – NON OFFICIELS',
                    default => 'LIVE – NON OFFICIEL',
                },
                'pollIntervalMs' => $state === 'OFFICIAL' ? null : 1000,
                'publishedAt' => $state === 'OFFICIAL' ? $lifecycle->created_at->toISOString() : null,
                'series' => $series,
            ];
        });
    }

    public function publish(Tournament $tournament, User $actor, ?string $note): array
    {
        return DB::transaction(function () use ($tournament, $actor, $note) {
            $event = $this->configuration->mutableTournament($tournament);
            $config = $this->configuration->configuration($event);
            throw_unless($this->configuration->state($config, $this->audit->latestLifecycle($event)?->action) === 'LOCKED',
                PublicApiException::class, 409, 'Verrouillez la saisie avant de publier les résultats.');
            $series = $this->standings($event);
            $this->audit->lifecycle($actor, $event, ScoringAuditService::PUBLISHED, ['series' => $series, 'note' => $note]);

            return $this->configuration->show($event);
        }, 3);
    }

    private function standings(Tournament $tournament, ?int $round = null): array
    {
        $series = ['FIRST_SERIES' => [], 'SECOND_SERIES' => []];
        $cards = $this->cards->eligibleCards($tournament)
            ->when($round, fn ($query) => $query->where('round', $round))
            ->with(['registration.user', 'registration.guest', 'competitionEntry.user', 'competitionEntry.guest', 'holeScores.tournamentScoringHole'])->get();
        foreach ($cards as $card) {
            $category = $card->competitionEntry
                ? RegistrationService::category($card->competitionEntry->handicap)
                : $card->registration->category;
            $series[$category][] = $this->row($card);
        }

        foreach ($series as &$rows) {
            usort($rows, self::compare(...));
            $rounds = [];
            foreach ($rows as $key => $row) {
                if ($row['holesPlayed'] > 0) {
                    $rounds[$row['round'] ?? 0][$key] = $row['relativeToPar'];
                }
            }
            foreach ($rounds as $scores) {
                $ties = array_count_values($scores);
                $position = 0;
                $rank = 0;
                $previous = null;
                foreach ($scores as $key => $score) {
                    $position++;
                    if ($score !== $previous) {
                        $rank = $position;
                        $previous = $score;
                    }
                    $rows[$key]['rank'] = ($ties[$score] > 1 ? 'T' : '').$rank;
                }
            }
        }
        unset($rows);

        return $series;
    }

    private static function compare(array $a, array $b): int
    {
        return ($a['relativeToPar'] === null) <=> ($b['relativeToPar'] === null)
            ?: $a['relativeToPar'] <=> $b['relativeToPar']
            ?: $a['finished'] <=> $b['finished']
            ?: $a['holesPlayed'] <=> $b['holesPlayed']
            ?: strcmp($a['lastName'], $b['lastName'])
            ?: strcmp($a['scorecardId'], $b['scorecardId']);
    }

    private function row(Scorecard $card): array
    {
        $registration = $card->competitionEntry ?? $card->registration;
        $total = $card->holeScores->sum('strokes');
        $par = $card->holeScores->sum('tournamentScoringHole.par_at_event');
        $holesPlayed = $card->holeScores->count();
        $finished = $holesPlayed === ScoringConfigurationService::HOLES;
        $participant = $registration->user ?? $registration->guest;

        return [
            'scorecardId' => (string) $card->id,
            'round' => $card->round,
            'userId' => $registration->user_id === null ? null : (string) $registration->user_id,
            'name' => $registration->participantName(),
            'lastName' => strtolower(Str::ascii($participant?->last_name ?: $registration->participantName())),
            'totalStrokes' => $holesPlayed ? $total : null,
            'relativeToPar' => $holesPlayed ? $total - $par : null,
            'holesPlayed' => $holesPlayed,
            'finished' => $finished,
            'progress' => $finished ? 'F' : 'Thru '.$holesPlayed.'/'.ScoringConfigurationService::HOLES,
            'rank' => null,
        ];
    }
}
