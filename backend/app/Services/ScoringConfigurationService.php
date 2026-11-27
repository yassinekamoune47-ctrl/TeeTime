<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\GolfCourse;
use App\Models\GolfCourseHole;
use App\Models\HoleScore;
use App\Models\Tournament;
use App\Models\TournamentScoringConfig;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class ScoringConfigurationService
{
    public const HOLES = 18;

    public function __construct(private ScoringAuditService $audit) {}

    public function mutableTournament(Tournament $tournament): Tournament
    {
        // Use the same first lock as registration and tournament administration.
        $event = Tournament::lockForUpdate()->findOrFail($tournament->getKey());
        $event->assertNotArchived();
        $this->assertSupported($event);
        throw_if(! $this->canChangeScoring($event), PublicApiException::class, 409, 'Le statut du tournoi ne permet pas de modifier le scoring.');

        return $event;
    }

    public function assertSupported(Tournament $tournament): void
    {
        throw_unless(in_array($tournament->competition_format, [null, 'STROKE_PLAY'], true),
            PublicApiException::class, 409, 'Le scoring D9 est réservé au Stroke Play brut.');
    }

    public function configuration(Tournament $tournament): TournamentScoringConfig
    {
        return TournamentScoringConfig::findOrFail($tournament->getKey());
    }

    public function show(Tournament $tournament): array
    {
        $config = $this->configuration($tournament);
        $action = $this->audit->latestLifecycle($tournament)?->action;
        $state = $this->state($config, $action);

        return [
            'tournamentId' => (string) $config->tournament_id,
            'golfCourseId' => (string) $config->golf_course_id,
            'frozenAt' => $config->frozen_at?->toISOString(),
            'state' => $state,
            'canEnterScores' => $state === 'LIVE' && $this->canChangeScoring($tournament),
            'canEditPars' => $this->canChangeScoring($tournament) && $this->canEditPars($config, $action),
            'holes' => $config->tournamentScoringHoles()->orderBy('hole_number')->get()->map(fn ($hole) => [
                'id' => (string) $hole->id,
                'golfCourseHoleId' => (string) $hole->golf_course_hole_id,
                'holeNumber' => $hole->hole_number,
                'par' => $hole->par_at_event,
            ])->all(),
        ];
    }

    private function canChangeScoring(Tournament $tournament): bool
    {
        return ! in_array($tournament->competition_state, ['SUSPENDED', 'CANCELLED', 'ARCHIVED'], true)
            && ! in_array($tournament->status, [Tournament::STATUS_ARCHIVE, Tournament::STATUS_RESULTATS_PUBLIES], true);
    }

    private function canEditPars(TournamentScoringConfig $config, ?string $action): bool
    {
        return ! $config->frozen_at || $action === ScoringAuditService::REOPENED
            || ($this->state($config, $action) === 'LIVE' && ! HoleScore::where('tournament_id', $config->tournament_id)->exists());
    }

    public function state(TournamentScoringConfig $config, ?string $action): string
    {
        return match ($action) {
            ScoringAuditService::PUBLISHED => 'OFFICIAL',
            ScoringAuditService::LOCKED => 'LOCKED',
            default => $config->frozen_at ? 'LIVE' : 'DRAFT',
        };
    }

    public function coursePars(GolfCourse $course): array
    {
        if ($course->number_of_holes !== self::HOLES) {
            throw ValidationException::withMessages(['golfCourseId' => 'Choisissez un parcours de 18 trous.']);
        }
        $holes = GolfCourseHole::where('golf_course_id', $course->id)
            ->whereBetween('hole_number', [1, self::HOLES])->orderBy('hole_number')->get()
            ->map(fn ($hole) => ['holeNumber' => $hole->hole_number, 'par' => $hole->par]);

        return [
            'golfCourseId' => (string) $course->id,
            'holes' => $holes->all(),
            'totalPar' => $holes->count() === self::HOLES ? $holes->sum('par') : null,
        ];
    }

    public function saveCoursePars(GolfCourse $course, array $holes, User $actor): array
    {
        return DB::transaction(function () use ($course, $holes, $actor) {
            $course = GolfCourse::lockForUpdate()->findOrFail($course->id);
            $before = $this->coursePars($course);
            $this->writePars($course, $holes);
            $after = $this->coursePars($course);
            if ($before !== $after) {
                AuditEvent::record($actor, 'scoring.course_pars_updated', $course, [
                    'before' => $before['holes'], 'after' => $after['holes'],
                ]);
            }

            return $after;
        }, 3);
    }

    /** Both callers lock the course. Only an explicit tournament save updates its snapshot. */
    private function writePars(GolfCourse $course, array $holes, ?TournamentScoringConfig $config = null): void
    {
        foreach ($holes as $hole) {
            $source = GolfCourseHole::updateOrCreate(
                ['golf_course_id' => $course->id, 'hole_number' => $hole['holeNumber']],
                ['par' => $hole['par']]
            );
            $config?->tournamentScoringHoles()->updateOrCreate(
                ['hole_number' => $source->hole_number],
                ['golf_course_id' => $course->id, 'golf_course_hole_id' => $source->id, 'par_at_event' => $source->par]
            );
        }
    }

    public function configure(Tournament $tournament, array $data, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $data, $actor) {
            $event = $this->mutableTournament($tournament);
            $course = GolfCourse::lockForUpdate()->findOrFail($data['golfCourseId']);
            $config = TournamentScoringConfig::find($event->id);
            $action = $this->audit->latestLifecycle($event)?->action;
            throw_if($config && ! $this->canEditPars($config, $action),
                PublicApiException::class, 409, 'Les pars du tournoi sont gelés.');
            if ($course->number_of_holes !== self::HOLES ||
                ($event->club_id !== null && (string) $event->club_id !== (string) $course->club_id)) {
                throw ValidationException::withMessages(['golfCourseId' => 'Choisissez un parcours de 18 trous compatible avec le club du tournoi.']);
            }
            throw_if($config && $config->golf_course_id !== (int) $course->id && $config->tournamentScoringHoles()->exists(),
                PublicApiException::class, 409, 'Le parcours est déjà référencé par les trous du tournoi.');

            $before = $config ? [
                'golfCourseId' => $config->golf_course_id,
                'pars' => $config->tournamentScoringHoles()->orderBy('hole_number')->pluck('par_at_event', 'hole_number')->all(),
            ] : null;
            $config = TournamentScoringConfig::updateOrCreate(
                ['tournament_id' => $event->id], ['golf_course_id' => $course->id]
            );
            $this->writePars($course, $data['holes'], $config);

            $result = $this->show($event);
            $after = [
                'golfCourseId' => (int) $result['golfCourseId'],
                'pars' => array_column($result['holes'], 'par', 'holeNumber'),
            ];
            if ($before !== $after) {
                $this->audit->lifecycle($actor, $event, ScoringAuditService::CONFIGURED, ['before' => $before, 'after' => $after]);
            }

            return $result;
        }, 3);
    }

    public function freeze(Tournament $tournament, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $actor) {
            $event = $this->mutableTournament($tournament);
            $config = $this->configuration($event);
            $state = $this->state($config, $this->audit->latestLifecycle($event)?->action);
            throw_unless(in_array($state, ['DRAFT', 'LIVE'], true),
                PublicApiException::class, 409, 'Le scoring est verrouillé ou publié.');

            $numbers = $config->tournamentScoringHoles()->orderBy('hole_number')->get();
            if ($numbers->pluck('hole_number')->all() !== range(1, self::HOLES)
                || $numbers->contains(fn ($hole) => $hole->par_at_event < 1 || $hole->par_at_event > 65535)) {
                throw ValidationException::withMessages(['holes' => 'Renseignez le par des 18 trous avant le gel.']);
            }
            if (! $config->frozen_at) {
                $config->update(['frozen_at' => now()]);
                $this->audit->lifecycle($actor, $event, ScoringAuditService::FROZEN, [
                    'golfCourseId' => $config->golf_course_id,
                    'frozenAt' => $config->frozen_at->toISOString(),
                    'pars' => $numbers->pluck('par_at_event', 'hole_number')->all(),
                ]);
            }


            return $this->show($event);
        }, 3);
    }

    public function assertLive(Tournament $event, TournamentScoringConfig $config): void
    {
        throw_unless($this->state($config, $this->audit->latestLifecycle($event)?->action) === 'LIVE',
            PublicApiException::class, 409, 'La saisie des scores est fermée.');
    }

    public function lock(Tournament $tournament, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $actor) {
            $event = $this->mutableTournament($tournament);
            $this->assertLive($event, $this->configuration($event));
            $this->audit->lifecycle($actor, $event, ScoringAuditService::LOCKED);

            return $this->show($event);
        }, 3);
    }

    public function reopen(Tournament $tournament, User $actor): array
    {
        return DB::transaction(function () use ($tournament, $actor) {
            $event = $this->mutableTournament($tournament);
            $state = $this->state($this->configuration($event), $this->audit->latestLifecycle($event)?->action);
            throw_unless(in_array($state, ['LOCKED', 'OFFICIAL'], true),
                PublicApiException::class, 409, 'Le scoring doit être verrouillé ou publié avant sa réouverture.');
            $this->audit->lifecycle($actor, $event, ScoringAuditService::REOPENED);

            return $this->show($event);
        }, 3);
    }
}
