<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\Scorecard;
use App\Models\Tournament;
use App\Models\TournamentScoringConfig;
use App\Models\User;
use App\Policies\ScoringPolicy;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class ScorecardService
{
    public function __construct(private ScoringConfigurationService $configuration, private ScoringAuditService $audit) {}

    public function eligibleCards(Tournament $tournament): Builder
    {
        if ($tournament->competition_format === null) {
            return $this->eligibleRegistrationCards($tournament);
        }

        $rounds = $this->scheduledRounds($tournament);
        $cards = Scorecard::where('tournament_id', $tournament->id);
        if ($rounds === []) {
            return $cards->whereRaw('1 = 0');
        }

        return $cards
            ->whereIn('competition_entry_id', $this->eligibleEntries($tournament)->select('competition_entries.id')->getQuery())
            ->where(function (Builder $cards) use ($rounds) {
                foreach ($rounds as $round => $entryIds) {
                    $cards->orWhere(fn (Builder $matches) => $matches->where('round', $round)->whereIntegerInRaw('competition_entry_id', $entryIds));
                }
            });
    }

    public function eligibleRegistrationCards(Tournament $tournament): Builder
    {
        return Scorecard::where('tournament_id', $tournament->id)
            ->whereIn('registration_id', $tournament->confirmedRegistrations()->select('registrations.id')->getQuery());
    }

    public function generate(Tournament $tournament): array
    {
        return DB::transaction(function () use ($tournament) {
            $event = $this->configuration->mutableTournament($tournament);
            $config = $this->configuration->configuration($event);
            $action = $this->audit->latestLifecycle($event)?->action;
            throw_unless(in_array($this->configuration->state($config, $action), ['DRAFT', 'LIVE'], true),
                PublicApiException::class, 409, 'La création de cartes est fermée.');
            $created = 0;
            if ($event->competition_format === null) {
                $event->confirmedRegistrations()->select('registrations.id')->chunkById(200, function ($registrations) use ($config, &$created) {
                    foreach ($registrations as $registration) {
                        $card = $config->scorecards()->firstOrCreate(['registration_id' => $registration->id]);
                        $created += (int) $card->wasRecentlyCreated;
                    }
                });
            } else {
                $created = $this->generateScheduled($event, $config);
            }

            return ['created' => $created, 'scorecards' => $this->cards($event)];
        }, 3);
    }

    /** Only the explicit generation action calls this under the tournament write lock. */
    private function generateScheduled(Tournament $event, TournamentScoringConfig $config): int
    {
        if ($event->competition_format !== 'STROKE_PLAY') {
            return 0;
        }
        $created = 0;
        foreach ($this->scheduledRounds($event) as $round => $entryIds) {
            $eligibleIds = $this->eligibleEntries($event)->whereIntegerInRaw('competition_entries.id', $entryIds)
                ->pluck('competition_entries.id');
            foreach ($eligibleIds as $entryId) {
                $created += (int) $config->scorecards()->firstOrCreate(['competition_entry_id' => $entryId, 'round' => $round])->wasRecentlyCreated;
            }
        }

        return $created;
    }

    public function cards(Tournament $tournament, ?User $actor = null, ?int $round = null): array
    {
        $this->configuration->configuration($tournament);

        $cards = $this->eligibleCards($tournament);
        if ($round !== null) {
            $cards->where('round', $round);
        }
        if ($actor && ! $actor->isAdmin()) {
            $groups = app(ScoringPolicy::class)->groups($tournament, $actor);
            abort_if($groups === [], 403, 'Aucun groupe ne vous est affecté pour ce tournoi.');
            $cards->where(function (Builder $query) use ($groups) {
                foreach ($groups as $group) {
                    $query->orWhere(fn (Builder $scope) => $scope->where('round', $group['round'])
                        ->whereIntegerInRaw('competition_entry_id', $group['entryIds']));
                }
            });
        }

        return $cards
            ->with(['registration.user', 'registration.guest', 'competitionEntry.user', 'competitionEntry.guest', 'holeScores'])
            ->orderBy('id')->get()->map(function (Scorecard $card) {
                $entry = $card->competitionEntry;
                $participant = $entry ?? $card->registration;

                return [
                    'id' => (string) $card->id,
                    'registrationId' => $entry ? null : (string) $card->registration_id,
                    'name' => $participant->participantName(),
                    'category' => $participant->category,
                    'scores' => $card->holeScores->map(fn ($score) => ScoreEntryService::dto($score))->all(),
                ] + ($entry ? ['competitionEntryId' => (string) $entry->id, 'round' => $card->round] : []);
            })->all();
    }

    private function eligibleEntries(Tournament $tournament): Builder
    {
        $entries = $tournament->competitionEntries()->getQuery()->where('status', 'CONFIRMED')
            ->where(fn (Builder $identity) => $identity
                ->where(fn (Builder $player) => $player->whereNotNull('user_id')->whereNull('guest_id'))
                ->orWhere(fn (Builder $guest) => $guest->whereNull('user_id')->whereNotNull('guest_id')));

        return RegistrationPayments::settled($entries);
    }

    private function scheduledRounds(Tournament $tournament): array
    {
        $rounds = [];
        foreach ($tournament->competition_groups ?? [] as $group) {
            $round = filter_var($group['round'] ?? null, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 20]]);
            if ($round === false) {
                continue;
            }
            foreach ($group['entryIds'] ?? [] as $entryId) {
                $id = filter_var($entryId, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
                if ($id !== false) {
                    $rounds[$round][$id] = $id;
                }
            }
        }

        return $rounds;
    }
}
