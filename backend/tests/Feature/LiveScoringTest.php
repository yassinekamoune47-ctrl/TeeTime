<?php

namespace Tests\Feature;

use App\Models\AuditEvent;
use App\Models\Club;
use App\Models\GolfCourse;
use App\Models\GolfCourseHole;
use App\Models\Guest;
use App\Models\HoleScore;
use App\Models\Tournament;
use App\Models\TournamentRegistration;
use App\Models\TournamentScoringConfig;
use App\Models\TournamentScoringHole;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LiveScoringTest extends TestCase
{
    private User $admin;

    private GolfCourse $course;

    private Tournament $event;

    protected function setUp(): void
    {
        parent::setUp();
        $this->assertSame('sqlite', DB::getDriverName());
        $this->assertSame(':memory:', DB::connection()->getDatabaseName());
        $this->artisan('migrate')->assertSuccessful();

        $this->admin = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        $club = Club::create(['name' => 'Club test D9', 'city' => 'Rabat', 'address' => 'Adresse test']);
        $this->course = GolfCourse::create([
            'club_id' => $club->id, 'name' => 'Parcours test D9', 'location' => 'Rabat',
            'number_of_holes' => 18, 'price_per_player' => 0,
        ]);
        $this->event = Tournament::create([
            'club_id' => $club->id, 'name' => 'Tournoi test D9', 'date' => now(), 'location' => 'Rabat',
            'status' => Tournament::STATUS_EN_DIRECT, 'entry_fee' => 0,
        ]);
    }

    public function test_course_pars_are_reusable_and_do_not_change_existing_tournament_snapshots(): void
    {
        Sanctum::actingAs($this->admin);
        $path = "/api/admin/golf-courses/{$this->course->id}/pars";
        $other = $this->course->replicate();
        $other->name = 'Autre parcours';
        $other->save();
        $second = "/api/admin/golf-courses/{$other->id}/pars";
        $this->getJson($path)->assertOk()->assertJsonPath('data.holes', [])->assertJsonPath('data.totalPar', null);
        $holes = $this->pars()['holes'];
        $this->putJson($path, ['holes' => array_reverse($holes)])->assertOk()
            ->assertJsonPath('data.totalPar', 71)->assertJsonPath('data.holes.0.holeNumber', 1);
        $this->getJson($second)->assertOk()->assertJsonCount(0, 'data.holes');
        $this->assertDatabaseCount('tournament_scoring_configs', 0);
        $saved = $this->getJson($path)->assertOk()->json('data');
        $this->putJson($this->path('configuration'), $saved)->assertOk();
        $this->postJson($this->path('freeze'))->assertOk();
        $holes[0]['par'] = 5;
        $this->putJson($path, compact('holes'))->assertOk()->assertJsonPath('data.totalPar', 73);
        $this->putJson($path, compact('holes'))->assertOk();
        $this->assertDatabaseCount('golf_course_holes', 18);
        $this->assertSame(2, AuditEvent::where('action', 'scoring.course_pars_updated')->count());
        $holes[0]['par'] = 4;
        $this->putJson($second, compact('holes'))->assertOk()->assertJsonPath('data.totalPar', 72);
        $this->getJson($path)->assertOk()->assertJsonPath('data.holes.0.par', 5);
        $this->getJson($this->path('configuration'))->assertOk()->assertJsonPath('data.holes.0.par', 3);
        $this->assertDatabaseCount('golf_course_holes', 36);
    }

    public function test_course_pars_require_admin_and_all_eighteen_distinct_valid_holes(): void
    {
        $path = "/api/admin/golf-courses/{$this->course->id}/pars";
        $payload = $this->pars();
        foreach (['PLAYER', 'SCOREKEEPER'] as $role) {
            Sanctum::actingAs(User::factory()->create(['role' => $role, 'status' => 'ACTIVE']));
            $this->getJson($path)->assertForbidden();
            $this->putJson($path, $payload)->assertForbidden();
        }
        Sanctum::actingAs($this->admin);
        foreach ([0, -1, 3.5, 65536, null] as $value) {
            $invalid = $payload;
            $invalid['holes'][0]['par'] = $value;
            $this->putJson($path, $invalid)->assertUnprocessable();
        }
        $payload['holes'][0]['holeNumber'] = 2;
        $this->putJson($path, $payload)->assertUnprocessable();
        array_shift($payload['holes']);
        $this->putJson($path, $payload)->assertUnprocessable();
        $this->course->update(['number_of_holes' => 9]);
        $this->putJson($path, $this->pars())->assertUnprocessable();
        $this->assertDatabaseCount('golf_course_holes', 0);
    }

    public function test_configuration_copies_all_pars_and_freezes_them(): void
    {
        Sanctum::actingAs($this->admin);
        $this->putJson($this->path('configuration'), $this->pars())->assertOk()->assertJsonCount(18, 'data.holes');
        $this->assertDatabaseCount('golf_course_holes', 18);
        $this->assertDatabaseHas('golf_course_holes', ['golf_course_id' => $this->course->id, 'hole_number' => 1, 'par' => 3]);
        $this->assertDatabaseHas('tournament_scoring_holes', ['tournament_id' => $this->event->id, 'hole_number' => 1, 'par_at_event' => 3]);
        $this->postJson($this->path('freeze'))->assertOk()->assertJsonPath('data.state', 'LIVE');
        $this->putJson($this->path('configuration'), $this->pars())->assertOk()->assertJsonPath('data.canEditPars', true);
    }

    public function test_freeze_rechecks_persisted_holes(): void
    {
        Sanctum::actingAs($this->admin);
        $payload = $this->pars();
        array_pop($payload['holes']);
        $this->putJson($this->path('configuration'), $payload)->assertUnprocessable()->assertJsonValidationErrors('holes');
        $config = TournamentScoringConfig::create(['tournament_id' => $this->event->id, 'golf_course_id' => $this->course->id]);
        foreach ($payload['holes'] as $hole) {
            $source = GolfCourseHole::create([
                'golf_course_id' => $this->course->id, 'hole_number' => $hole['holeNumber'], 'par' => $hole['par'],
            ]);
            $config->tournamentScoringHoles()->create([
                'golf_course_id' => $this->course->id, 'golf_course_hole_id' => $source->id,
                'hole_number' => $source->hole_number, 'par_at_event' => $source->par,
            ]);
        }
        $this->assertDatabaseCount('tournament_scoring_holes', 17);
        $this->postJson($this->path('freeze'))->assertUnprocessable()->assertJsonValidationErrors('holes');
        $this->assertNull(TournamentScoringConfig::findOrFail($this->event->id)->frozen_at);
    }

    public function test_scoring_lifecycle_audits_configuration_and_freeze_and_preserves_publications(): void
    {
        $this->registration('Adams');
        $this->configure();
        $this->putJson($this->path('configuration'), $this->pars())->assertOk();
        $this->postJson($this->path('lock'))->assertConflict();
        $this->postJson($this->path('reopen'))->assertConflict();
        $configAudit = AuditEvent::where('action', 'scoring.configured')->sole();
        $this->assertSame($this->admin->id, (int) $configAudit->actor_id);
        $this->assertNull($configAudit->metadata['before']);
        $this->assertCount(18, $configAudit->metadata['after']['pars']);
        $this->assertSame(3, $configAudit->metadata['after']['pars'][1]);

        [$card] = $this->ready();
        $frozenAt = $this->postJson($this->path('freeze'))->assertOk()
            ->assertJsonPath('data.state', 'LIVE')->json('data.frozenAt');
        $freeze = AuditEvent::where('action', 'scoring.frozen')->sole();
        $this->assertSame($this->admin->id, (int) $freeze->actor_id);
        $this->assertSame($frozenAt, $freeze->metadata['frozenAt']);
        $this->assertSame($configAudit->metadata['after']['pars'], $freeze->metadata['pars']);

        $changed = $this->pars();
        $changed['holes'][0]['par'] = 5;
        $this->putJson($this->path('configuration'), $this->pars())->assertOk();
        $this->postJson($this->holePath($card), ['strokes' => 4])->assertCreated();
        $this->putJson($this->path('configuration'), $changed)->assertConflict();
        $this->postJson($this->path('lock'))->assertOk();
        $this->postJson($this->path('freeze'))->assertConflict();
        $this->getJson($this->leaderboard())->assertOk()->assertJsonPath('data.state', 'LOCKED')
            ->assertJsonPath('data.label', 'SCORES VERROUILLÉS – NON OFFICIELS');
        $this->postJson($this->path('publish'), ['note' => 'Première publication'])->assertOk();
        $this->postJson($this->path('freeze'))->assertConflict();
        $this->postJson($this->path('publish'))->assertConflict();
        $publication = AuditEvent::where('action', 'scoring.published')->sole();

        $this->postJson($this->path('reopen'))->assertOk()->assertJsonPath('data.state', 'LIVE');
        $this->putJson($this->path('configuration'), $changed)->assertOk()
            ->assertJsonPath('data.state', 'LIVE')->assertJsonPath('data.frozenAt', $frozenAt);
        $edit = AuditEvent::where('action', 'scoring.configured')->latest('id')->firstOrFail();
        $this->assertSame(3, $edit->metadata['before']['pars'][1]);
        $this->assertSame(5, $edit->metadata['after']['pars'][1]);
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 4)
            ->assertJsonPath('data.series.FIRST_SERIES.0.relativeToPar', -1);
        $this->assertSame(1, $publication->refresh()->metadata['series']['FIRST_SERIES'][0]['relativeToPar']);
        $this->assertSame('Première publication', $publication->metadata['note']);
        $this->assertSame(
            ['scoring.configured', 'scoring.frozen', 'scoring.locked', 'scoring.published', 'scoring.reopened', 'scoring.configured'],
            AuditEvent::where('subject_type', 'tournaments')->where('subject_id', (string) $this->event->id)
                ->where('action', 'like', 'scoring.%')->orderBy('id')->pluck('action')->all(),
        );
    }

    public function test_a_failed_freeze_audit_keeps_configuration_in_draft(): void
    {
        $this->configure();
        AuditEvent::creating(function (AuditEvent $event) {
            if ($event->action === 'scoring.frozen') {
                throw new \RuntimeException('Audit unavailable');
            }
        });

        $this->postJson($this->path('freeze'))->assertServerError();
        $this->getJson($this->path('configuration'))->assertOk()
            ->assertJsonPath('data.state', 'DRAFT')->assertJsonPath('data.frozenAt', null);
        $this->assertDatabaseCount('tournament_scoring_holes', 18);
        $this->assertDatabaseMissing('audit_events', ['action' => 'scoring.frozen']);
    }

    public function test_scorecards_are_created_once_for_eligible_registrations(): void
    {
        $eligible = $this->registration('Adams');
        $this->registration('Brown', payment: 'PENDING_PAYMENT');
        $this->registration('Clark', status: 'CANCELLED');

        $this->configure();
        $this->postJson($this->path('scorecards'))
            ->assertOk()->assertJsonPath('data.created', 1)->assertJsonPath('data.scorecards.0.registrationId', (string) $eligible->id);
        $this->postJson($this->path('scorecards'))->assertOk()->assertJsonPath('data.created', 0)->assertJsonCount(1, 'data.scorecards');
        $this->getJson($this->path('scorecards'))->assertOk()->assertJsonCount(1, 'data');
        $this->assertDatabaseCount('scorecards', 1);
    }

    public function test_apex_cards_are_created_for_confirmed_players_and_guests_once_per_scheduled_round(): void
    {
        $this->event->update(['competition_format' => 'STROKE_PLAY']);
        $player = User::factory()->create();
        $guest = Guest::create(['first_name' => 'Test', 'last_name' => 'Guest', 'gender' => 'MALE', 'current_handicap' => 4]);
        $entry = fn (array $fields) => $this->event->competitionEntries()->create($fields + [
            'reference' => (string) Str::ulid(), 'status' => 'CONFIRMED', 'handicap' => 4, 'category' => 'Série ouverte',
        ]);
        $playerEntry = $entry(['user_id' => $player->id, 'payment_status' => 'PAID']);
        $guestEntry = $entry(['guest_id' => $guest->id, 'payment_status' => 'WAIVED']);
        $unpaid = $entry(['user_id' => User::factory()->create()->id, 'payment_status' => 'PENDING_PAYMENT']);
        $cancelled = $entry(['user_id' => User::factory()->create()->id, 'status' => 'CANCELLED']);
        $entry(['user_id' => User::factory()->create()->id]);
        $this->event->update(['competition_groups' => [
            ['round' => 1, 'entryIds' => [$playerEntry->id, $guestEntry->id, $unpaid->id, $cancelled->id]],
            ['round' => 2, 'entryIds' => [$playerEntry->id]],
        ]]);

        $this->configure();
        $this->postJson($this->path('freeze'))->assertOk();
        $this->assertDatabaseCount('scorecards', 0);
        $this->postJson($this->path('scorecards'))->assertOk()->assertJsonPath('data.created', 3);
        $cards = $this->getJson($this->path('scorecards'))->assertOk()
            ->assertJsonCount(3, 'data')->json('data');
        $this->postJson($this->path('scorecards'))->assertOk()->assertJsonPath('data.created', 0);
        $this->assertDatabaseCount('scorecards', 3);
        $this->assertSame([1, 2], $playerEntry->scorecards()->orderBy('round')->pluck('round')->all());
        $guestCard = $guestEntry->scorecards()->sole();
        $this->assertSame($guestEntry->id, $guestCard->competitionEntry->id);
        $this->assertNull($guestCard->registration_id);
        $this->assertContains('Test Guest', array_column($cards, 'name'));
        foreach ($playerEntry->scorecards as $card) {
            $this->postJson($this->holePath((string) $card->id), ['strokes' => 4])->assertCreated();
        }
        foreach ([1, 2, 1] as $round) {
            $filtered = $this->getJson($this->path('scorecards').'?round='.$round)->assertOk()->json('data');
            $this->assertCount($round === 1 ? 2 : 1, $filtered);
            $this->assertSame([$round], array_values(array_unique(array_column($filtered, 'round'))));
            $this->assertSame(4, collect($filtered)->firstWhere('competitionEntryId', (string) $playerEntry->id)['scores'][0]['strokes']);
            $board = $this->getJson($this->path('leaderboard').'?round='.$round)->assertOk()->json('data.series');
            $this->assertSame([$round], array_values(array_unique(array_column(array_merge(...array_values($board)), 'round'))));
        }
        $this->getJson($this->path('scorecards').'?round=21')->assertUnprocessable();
        $this->assertDatabaseCount('scorecards', 3);
        $this->assertDatabaseCount('hole_scores', 2);
        $this->assertSame(2, AuditEvent::where('action', 'scoring.score_entered')->count());
        $this->getJson($this->leaderboard())->assertOk();

        $playerEntry->update(['status' => 'CANCELLED']);
        $replacement = $entry(['user_id' => $player->id, 'payment_status' => 'NOT_REQUIRED']);
        $this->event->update(['competition_groups' => [
            ['round' => 1, 'entryIds' => [$guestEntry->id, $replacement->id]],
        ]]);
        $this->getJson($this->path('scorecards'))->assertOk()->assertJsonCount(1, 'data');
        $this->patchJson($this->holePath((string) $playerEntry->scorecards->first()->id), ['strokes' => 5, 'version' => 1])
            ->assertNotFound();
        $this->postJson($this->path('scorecards'))->assertOk()->assertJsonPath('data.created', 1)
            ->assertJsonPath('data.scorecards.1.competitionEntryId', (string) $replacement->id)
            ->assertJsonPath('data.scorecards.1.registrationId', null)->assertJsonPath('data.scorecards.1.scores', []);
        $this->assertDatabaseCount('scorecards', 4);
        $this->assertDatabaseCount('hole_scores', 2);
    }

    public function test_anonymous_leaderboard_returns_fresh_data_and_identifies_the_viewer_privately(): void
    {
        $player = $this->registration('Adams');
        [$card] = $this->ready();
        $uri = $this->leaderboard();
        auth()->forgetGuards();
        $this->getJson($uri)->assertOk()
            ->assertJsonPath('data.pollIntervalMs', 1000)
            ->assertJsonPath('data.series.FIRST_SERIES.0.progress', 'Thru 0/18')
            ->assertJsonPath('data.series.FIRST_SERIES.0.isViewer', false)
            ->assertJsonMissingPath('data.series.FIRST_SERIES.0.userId');

        Sanctum::actingAs($this->admin);
        $this->postJson($this->holePath($card), ['strokes' => 4, 'recorded_by' => $player->user_id])
            ->assertCreated()->assertJsonPath('data.version', 1)
            ->assertJsonPath('data.recordedBy', (string) $this->admin->id);
        Sanctum::actingAs($player->user);
        $start = hrtime(true);
        $this->getJson($uri)->assertOk()
            ->assertJsonPath('data.series.FIRST_SERIES.0.progress', 'Thru 1/18')
            ->assertJsonPath('data.series.FIRST_SERIES.0.relativeToPar', 1)
            ->assertJsonPath('data.series.FIRST_SERIES.0.isViewer', true)
            ->assertJsonPath('data.series.FIRST_SERIES.0.rank', '1');
        $this->assertLessThan(3_000_000_000, hrtime(true) - $start);
    }

    public function test_lock_publication_reopening_and_version_conflicts(): void
    {
        $this->registration('Adams');
        [$card] = $this->ready();
        $path = $this->holePath($card);

        $this->postJson($this->path('publish'))->assertConflict();
        $this->postJson($path, ['strokes' => 4])->assertCreated();
        $this->postJson($path, ['strokes' => 6])->assertConflict()
            ->assertJsonPath('data.currentScore.strokes', 4);
        $this->postJson($this->path('lock'))->assertOk()->assertJsonPath('data.state', 'LOCKED');
        $this->postJson($this->holePath($card, 2), ['strokes' => 4])->assertConflict();
        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertConflict();
        $this->postJson($this->path('publish'))->assertOk()->assertJsonPath('data.state', 'OFFICIAL');
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'OFFICIAL')->assertJsonPath('data.pollIntervalMs', null)
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 4);
        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertConflict();

        $editor = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'ACTIVE']);
        Sanctum::actingAs($editor);
        $this->postJson($this->path('reopen'))->assertOk()->assertJsonPath('data.state', 'LIVE');
        $this->patchJson($path, ['strokes' => 5, 'version' => 1, 'updated_by' => $this->admin->id])
            ->assertOk()->assertJsonPath('data.version', 2)
            ->assertJsonPath('data.recordedBy', (string) $this->admin->id)
            ->assertJsonPath('data.updatedBy', (string) $editor->id);
        $this->patchJson($path, ['strokes' => 9, 'version' => 1])->assertConflict()
            ->assertJsonPath('code', 'SCORE_VERSION_CONFLICT')
            ->assertJsonPath('data.currentScore.version', 2)
            ->assertJsonPath('data.currentScore.strokes', 5);
        $correction = AuditEvent::where('action', 'scoring.score_corrected')->sole();
        $this->assertSame($editor->id, (int) $correction->actor_id);
        $this->assertSame(['strokes' => 4, 'version' => 1], $correction->metadata['before']);
        $this->assertSame(['strokes' => 5, 'version' => 2], $correction->metadata['after']);
        $this->assertNotNull($correction->created_at);
    }

    public function test_series_partial_cards_and_pga_ties(): void
    {
        foreach (['Adams', 'Brown', 'Clark', 'Davis', 'Evans'] as $name) {
            $this->registration($name);
        }
        $this->registration('Flores', category: 'SECOND_SERIES');
        [$partial, $secondTie, $firstTie, $next, $winner, $secondSeries] = $this->ready();
        $holes = TournamentScoringHole::where('tournament_id', $this->event->id)->orderBy('hole_number')->get();
        foreach ([$secondTie => 1, $firstTie => 1, $next => 2, $winner => 0, $secondSeries => 0, $partial => 0] as $card => $overPar) {
            foreach ((string) $card === $partial ? $holes->take(1) : $holes as $hole) {
                HoleScore::create([
                    'tournament_id' => $this->event->id, 'scorecard_id' => $card,
                    'tournament_scoring_hole_id' => $hole->id, 'recorded_by' => $this->admin->id,
                    'strokes' => $hole->par_at_event + ($hole->hole_number === 1 ? $overPar : 0),
                ]);
            }
        }

        $board = $this->getJson($this->leaderboard())->assertOk();
        $first = $board->json('data.series.FIRST_SERIES');
        $this->assertSame(['T1', 'T1', 'T3', 'T3', '5'], array_column($first, 'rank'));
        $this->assertSame(['Adams', 'Evans', 'Brown', 'Clark', 'Davis'], array_map(
            fn (array $row) => str_replace('Joueur ', '', $row['name']), $first
        ));
        $this->assertSame('Thru 1/18', $first[0]['progress']);
        $this->assertSame('F', $first[1]['progress']);
        $this->assertSame(0, $first[1]['relativeToPar']);
        $this->assertSame(array_sum(array_column($this->pars()['holes'], 'par')), $first[1]['totalStrokes']);
        $board->assertJsonPath('data.series.SECOND_SERIES.0.rank', '1');
    }

    public function test_unauthorized_users_cannot_enter_scores_and_private_board_is_hidden(): void
    {
        $player = $this->registration('Adams');
        $other = $this->registration('Brown');
        [$card, $otherCard] = $this->ready();
        auth()->forgetGuards();
        $this->postJson($this->holePath($card), ['strokes' => 4])->assertUnauthorized();

        Sanctum::actingAs($player->user);
        $this->getJson($this->path('scorecards'))->assertForbidden();
        $this->postJson($this->holePath($card), ['strokes' => 4])->assertForbidden();
        $this->patchJson($this->holePath($card), ['strokes' => 5, 'version' => 1])->assertForbidden();
        $this->postJson($this->path('reopen'))->assertForbidden();
        Sanctum::actingAs($other->user);
        $this->postJson($this->holePath($otherCard), ['strokes' => 4])->assertForbidden();
        $this->assertDatabaseCount('hole_scores', 0);

        $this->event->update(['competition_private' => true]);
        $this->getJson($this->leaderboard())->assertNotFound();
    }

    public function test_inactive_admin_cannot_read_write_or_correct_scores(): void
    {
        $this->registration('Adams');
        [$card] = $this->ready();
        $path = $this->holePath($card);
        $this->postJson($path, ['strokes' => 4])->assertCreated();
        $inactive = User::factory()->create(['role' => 'ADMIN_APEX', 'status' => 'SUSPENDED']);
        Sanctum::actingAs($inactive);

        $this->getJson($this->path('scorecards'))->assertForbidden();
        $this->postJson($this->holePath($card, 2), ['strokes' => 5])->assertForbidden();
        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertForbidden();
        $this->assertDatabaseHas('hole_scores', ['scorecard_id' => $card, 'strokes' => 4, 'version' => 1]);
        $this->assertDatabaseCount('hole_scores', 1);
        $this->assertDatabaseMissing('audit_events', ['action' => 'scoring.score_corrected']);
    }

    public function test_a_scorecard_from_another_tournament_cannot_be_scored(): void
    {
        $this->registration('Adams');
        $this->ready();
        $local = $this->event;
        $this->event = $local->replicate();
        $this->event->save();
        $this->registration('Brown');
        [$foreignCard] = $this->ready();
        $foreignPath = $this->holePath($foreignCard);
        $this->postJson($foreignPath, ['strokes' => 4])->assertCreated();

        $this->event = $local;
        $path = $this->holePath($foreignCard);
        $this->postJson($path, ['strokes' => 5])->assertNotFound();
        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertNotFound();
        $this->getJson($this->path('scorecards'))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonMissing(['id' => $foreignCard]);
        $this->assertDatabaseHas('hole_scores', ['scorecard_id' => $foreignCard, 'strokes' => 4, 'version' => 1]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'scoring.score_corrected']);
    }

    public function test_admin_can_convert_an_existing_player_without_losing_their_registration(): void
    {
        $registration = $this->registration('Adams');
        $player = $registration->user;
        $oldToken = $player->createToken('test');
        $path = '/api/admin/scorekeepers/'.$player->id;

        Sanctum::actingAs($player);
        $this->putJson($path)->assertForbidden();
        Sanctum::actingAs($this->admin);
        $this->putJson('/api/admin/scorekeepers/'.$this->admin->id)->assertConflict();
        $this->putJson($path)->assertOk()->assertJsonPath('data.role', User::ROLE_SCOREKEEPER)
            ->assertJsonPath('data.email', $player->email);
        $this->putJson($path)->assertOk();
        $this->assertDatabaseHas('registrations', ['id' => $registration->id, 'user_id' => $player->id]);
        $this->assertDatabaseMissing('personal_access_tokens', ['id' => $oldToken->accessToken->id]);
        $this->assertSame(User::ROLE_PLAYER, AuditEvent::where('action', 'scoring.scorekeeper_promoted')->sole()->metadata['before']);
        $this->getJson('/api/admin/scorekeepers')->assertOk()->assertJsonPath('data.0.id', $player->id);

        Sanctum::actingAs($player->refresh());
        $this->getJson('/api/me/registrations')->assertForbidden();
        $this->getJson('/api/scorekeeper/assignments')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_assigned_scorekeeper_can_only_read_and_score_their_group(): void
    {
        $this->get('/api/scorekeeper/assignments')->assertUnauthorized();
        Sanctum::actingAs($this->admin);
        $keeperId = $this->postJson('/api/admin/scorekeepers', [
            'firstName' => 'Anissa', 'lastName' => 'Marqueuse',
            'email' => 'marqueuse@example.test', 'password' => 'Un mot de passe long',
        ])->assertCreated()->json('data.id');
        $keeper = User::findOrFail($keeperId);
        $this->assertSame(User::ROLE_SCOREKEEPER, $keeper->normalizedRole());
        $this->event->update([
            'competition_format' => 'STROKE_PLAY', 'competition_state' => 'PUBLISHED',
            'competition_rules' => ['waitlist' => false, 'approval' => false],
        ]);
        $groups = [];
        foreach (['Adams', 'Brown'] as $index => $name) {
            $player = User::factory()->create([
                'role' => 'PLAYER', 'status' => 'ACTIVE', 'first_name' => 'Joueur', 'last_name' => $name,
            ]);
            $entry = $this->event->competitionEntries()->create([
                'user_id' => $player->id, 'reference' => (string) Str::ulid(), 'status' => 'CONFIRMED',
                'handicap' => $index === 0 ? 4 : 12, 'category' => 'Catégorie personnalisée',
            ]);
            $groups[] = [
                'groupId' => (string) Str::uuid(), 'round' => 1, 'time' => now()->toISOString(),
                'hole' => $index + 1, 'entryIds' => [$entry->id], 'size' => 1,
                'scorekeeperUserId' => null,
            ];
        }
        $this->event->update(['competition_groups' => $groups]);
        $assignment = $this->path('groups/'.$groups[0]['groupId']);
        $otherAssignment = $this->path('groups/'.$groups[1]['groupId']);
        $this->putJson($assignment, ['scorekeeperUserId' => User::factory()->create(['role' => 'PLAYER'])->id])
            ->assertUnprocessable()->assertJsonValidationErrors('scorekeeperUserId');
        $this->putJson($assignment, ['scorekeeperUserId' => $keeper->id])->assertOk()
            ->assertJsonPath('data.0.scorekeeperUserId', $keeper->id);
        $this->putJson($otherAssignment, ['scorekeeperUserId' => $keeper->id])->assertOk();
        Sanctum::actingAs($keeper);
        $this->getJson('/api/scorekeeper/assignments')->assertOk()->assertJsonCount(2, 'data.0.groups');
        Sanctum::actingAs($this->admin);
        $this->putJson($otherAssignment, ['scorekeeperUserId' => null])->assertOk();
        $this->getJson('/api/tournaments/'.$this->event->id)->assertOk()
            ->assertJsonMissingPath('data.groups.0.scorekeeperUserId')->assertJsonMissingPath('data.groups.0.entryIds');
        $this->ready();
        $cards = $this->getJson($this->path('scorecards'))->assertOk();
        $cards->assertJsonCount(2, 'data');
        $cardsByEntry = array_column($cards->json('data'), 'id', 'competitionEntryId');
        $ownCard = $cardsByEntry[$groups[0]['entryIds'][0]];
        $otherCard = $cardsByEntry[$groups[1]['entryIds'][0]];
        $otherPath = $this->holePath($otherCard);
        $this->postJson($otherPath, ['strokes' => 4])->assertCreated();

        Sanctum::actingAs($keeper);
        $this->getJson('/api/scorekeeper/assignments')->assertOk()->assertJsonCount(1, 'data.0.groups');
        $this->getJson('/api/scorekeeper/tournaments/'.$this->event->id)->assertOk()
            ->assertJsonPath('data.cards.0.id', $ownCard)
            ->assertJsonMissingPath('data.cards.1');
        $this->getJson('/api/me/registrations')->assertForbidden();
        $this->getJson('/api/admin/scorekeepers')->assertForbidden();
        $this->putJson($assignment, ['scorekeeperUserId' => null])->assertForbidden();
        $this->getJson($this->path('scorecards'))->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $ownCard);
        $path = $this->holePath($ownCard);
        $this->postJson($path, ['strokes' => 4])->assertCreated()->assertJsonPath('data.version', 1);
        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertOk()->assertJsonPath('data.version', 2);
        $this->patchJson($path, ['strokes' => 6, 'version' => 1])->assertConflict()
            ->assertJsonPath('code', 'SCORE_VERSION_CONFLICT')->assertJsonPath('data.currentScore.version', 2);
        $this->postJson($otherPath, ['strokes' => 6])->assertForbidden()->assertJsonMissingPath('data.currentScore');
        $this->patchJson($otherPath, ['strokes' => 6, 'version' => 1])->assertForbidden();
        $this->assertDatabaseHas('hole_scores', ['scorecard_id' => $otherCard, 'strokes' => 4, 'version' => 1]);
        $audit = AuditEvent::where('action', 'scoring.score_corrected')->sole();
        $this->assertSame($keeper->id, (int) $audit->actor_id);
        $this->assertSame(['strokes' => 4, 'version' => 1], $audit->metadata['before']);
        $this->assertSame(['strokes' => 5, 'version' => 2], $audit->metadata['after']);
        Sanctum::actingAs($this->admin);
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonFragment(['scorecardId' => $ownCard, 'round' => 1, 'totalStrokes' => 5]);
        $this->putJson($assignment, ['scorekeeperUserId' => null])->assertOk();
        $this->assertSame([$keeper->id, $keeper->id, null, null], AuditEvent::where('action', 'scoring.scorekeeper_assigned')->orderBy('id')
            ->get()->map(fn (AuditEvent $event) => $event->metadata['after'])->all());
        Sanctum::actingAs($keeper);
        $this->getJson($this->path('scorecards'))->assertForbidden();
        $this->patchJson($path, ['strokes' => 6, 'version' => 2])->assertForbidden();
    }

    public function test_a_hole_from_another_tournament_cannot_be_scored(): void
    {
        $this->registration('Adams');
        [$card] = $this->ready();
        $other = $this->event->replicate();
        $other->save();
        $this->putJson("/api/admin/tournaments/{$other->id}/scoring/configuration", $this->pars())->assertOk();
        $foreignHole = TournamentScoringHole::where('tournament_id', $other->id)->firstOrFail();
        $this->postJson($this->path("scorecards/{$card}/holes/{$foreignHole->id}"), ['strokes' => 4])->assertNotFound();
        $this->assertDatabaseCount('hole_scores', 0);
    }

    public function test_d9_route_access_matrix_and_request_validation(): void
    {
        $registration = $this->registration('Adams');
        $assigned = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $unassigned = User::factory()->create(['role' => 'PLAYER', 'status' => 'ACTIVE']);
        $entry = $this->event->competitionEntries()->create([
            'user_id' => $registration->user_id, 'reference' => (string) Str::ulid(),
            'status' => 'CONFIRMED', 'handicap' => 4, 'category' => 'FIRST_SERIES',
        ]);
        $this->event->update(['competition_format' => 'STROKE_PLAY', 'competition_state' => 'PUBLISHED',
            'competition_groups' => [[
                'groupId' => (string) Str::uuid(), 'round' => 1, 'time' => now()->toISOString(),
                'hole' => 1, 'entryIds' => [$entry->id], 'size' => 1, 'scorekeeperUserId' => $assigned->id,
            ]],
        ]);

        $this->putJson($this->path('configuration'), $this->pars())->assertUnauthorized();
        $this->getJson($this->path('scorecards'))->assertUnauthorized();
        Sanctum::actingAs($this->admin);
        $this->getJson($this->path('configuration'))->assertNotFound();
        $this->putJson($this->path('configuration'), ['golfCourseId' => $this->course->id, 'holes' => []])
            ->assertUnprocessable()->assertJsonValidationErrors('holes');
        $this->configure();
        $this->getJson($this->path('configuration'))->assertOk()->assertJsonPath('data.state', 'DRAFT');
        $this->postJson($this->path('freeze'))->assertOk()->assertJsonPath('data.state', 'LIVE');
        $card = $this->postJson($this->path('scorecards'))->assertOk()->json('data.scorecards.0.id');
        $holePath = $this->holePath($card);

        foreach ([$assigned, $unassigned] as $viewer) {
            Sanctum::actingAs($viewer);
            $this->getJson($this->path('configuration'))->assertForbidden();
            $this->putJson($this->path('configuration'), $this->pars())->assertForbidden();
            $this->getJson($this->path('scorecards'))->assertForbidden();
            $this->postJson($this->path('scorecards'))->assertForbidden();
            $this->postJson($holePath, ['strokes' => 4])->assertForbidden();
            $this->patchJson($holePath, ['strokes' => 5, 'version' => 1])->assertForbidden();
            foreach (['freeze', 'lock', 'publish', 'reopen'] as $action) {
                $this->postJson($this->path($action))->assertForbidden();
            }
            $this->getJson($this->leaderboard())->assertOk();
        }
        $this->assertDatabaseCount('hole_scores', 0);

        Sanctum::actingAs($this->admin);
        $this->getJson($this->path('scorecards'))->assertOk()->assertJsonCount(1, 'data');
        $this->postJson($holePath, ['strokes' => 0])->assertUnprocessable()->assertJsonValidationErrors('strokes');
        $this->postJson($holePath, ['strokes' => 4])->assertCreated()->assertJsonPath('data.version', 1);
        $this->postJson($holePath, ['strokes' => 4])->assertConflict()->assertJsonPath('code', 'SCORE_VERSION_CONFLICT');
        $this->patchJson($holePath, ['strokes' => 5])->assertUnprocessable()->assertJsonValidationErrors('version');
        $this->patchJson($holePath, ['strokes' => 5, 'version' => 1])->assertOk()->assertJsonPath('data.version', 2);
        $this->patchJson($holePath, ['strokes' => 6, 'version' => 1])->assertConflict();
        $this->postJson($this->path('publish'))->assertConflict();
        $this->postJson($this->path('lock'))->assertOk()->assertJsonPath('data.state', 'LOCKED');
        $this->postJson($this->path('publish'), ['note' => str_repeat('a', 501)])
            ->assertUnprocessable()->assertJsonValidationErrors('note');
        $this->postJson($this->path('publish'), ['note' => 'Audit D9'])->assertOk()->assertJsonPath('data.state', 'OFFICIAL');
        $this->getJson($this->leaderboard())->assertOk()->assertJsonPath('data.state', 'OFFICIAL');
        $this->postJson($this->path('reopen'))->assertOk()->assertJsonPath('data.state', 'LIVE');
    }

    public function test_a_failed_audit_rolls_back_a_score_correction(): void
    {
        $this->registration('Adams');
        [$card] = $this->ready();
        $path = $this->holePath($card);
        $this->postJson($path, ['strokes' => 4])->assertCreated();

        AuditEvent::creating(function (AuditEvent $event) {
            if ($event->action === 'scoring.score_corrected') {
                throw new \RuntimeException('Audit unavailable');
            }
        });

        $this->patchJson($path, ['strokes' => 5, 'version' => 1])->assertServerError();
        $this->assertDatabaseHas('hole_scores', ['scorecard_id' => $card, 'strokes' => 4, 'version' => 1, 'updated_by' => null]);
        $this->assertDatabaseMissing('audit_events', ['action' => 'scoring.score_corrected']);
    }

    public function test_the_official_board_preserves_the_published_standings(): void
    {
        $registration = $this->registration('Adams');
        [$card] = $this->ready();
        $this->postJson($this->holePath($card), ['strokes' => 4])->assertCreated();
        $this->postJson($this->path('lock'))->assertOk();
        $this->postJson($this->path('publish'))->assertOk();

        $registration->user->update(['last_name' => 'Brown']);
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.series.FIRST_SERIES.0.name', 'Joueur Adams');
        $this->postJson($this->path('reopen'))->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.series.FIRST_SERIES.0.name', 'Joueur Brown');
    }

    public function test_leaderboard_preserves_raw_partial_totals_through_publication_and_reopening(): void
    {
        $this->registration('Adams');
        $this->registration('Brown', category: 'SECOND_SERIES');
        $this->configure();
        $this->postJson($this->path('scorecards'))->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'DRAFT')
            ->assertJsonPath('data.series', ['FIRST_SERIES' => [], 'SECOND_SERIES' => []]);

        [$card] = $this->ready();
        $this->postJson($this->holePath($card, 1), ['strokes' => 2])->assertCreated();
        $this->postJson($this->holePath($card, 18), ['strokes' => 5])->assertCreated();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'LIVE')
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 7)
            ->assertJsonPath('data.series.FIRST_SERIES.0.relativeToPar', 0)
            ->assertJsonPath('data.series.FIRST_SERIES.0.holesPlayed', 2)
            ->assertJsonPath('data.series.FIRST_SERIES.0.rank', '1')
            ->assertJsonPath('data.series.SECOND_SERIES.0.totalStrokes', null)
            ->assertJsonPath('data.series.SECOND_SERIES.0.relativeToPar', null)
            ->assertJsonPath('data.series.SECOND_SERIES.0.rank', null);
        $this->postJson($this->path('lock'))->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'LOCKED')
            ->assertJsonPath('data.publishedAt', null)
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 7);
        $this->postJson($this->path('publish'))->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'OFFICIAL')
            ->assertJsonPath('data.pollIntervalMs', null)
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 7)
            ->assertJsonPath('data.series.FIRST_SERIES.0.finished', false);

        $this->postJson($this->path('reopen'))->assertOk();
        $this->patchJson($this->holePath($card, 18), ['strokes' => 4, 'version' => 1])->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'LIVE')
            ->assertJsonPath('data.publishedAt', null)
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 6)
            ->assertJsonPath('data.series.FIRST_SERIES.0.relativeToPar', -1);
        $this->postJson($this->path('lock'))->assertOk();
        $this->postJson($this->path('publish'))->assertOk();
        $this->getJson($this->leaderboard())->assertOk()
            ->assertJsonPath('data.state', 'OFFICIAL')
            ->assertJsonPath('data.series.FIRST_SERIES.0.totalStrokes', 6);
    }

    private function path(string $suffix): string
    {
        return "/api/admin/tournaments/{$this->event->id}/scoring/{$suffix}";
    }

    private function leaderboard(): string
    {
        return "/api/tournaments/{$this->event->id}/leaderboard";
    }

    private function holePath(string $card, int $number = 1): string
    {
        $hole = TournamentScoringHole::where('tournament_id', $this->event->id)->where('hole_number', $number)->firstOrFail();

        return $this->path("scorecards/{$card}/holes/{$hole->id}");
    }

    private function pars(): array
    {
        return ['golfCourseId' => $this->course->id, 'holes' => array_map(
            fn (int $hole) => ['holeNumber' => $hole, 'par' => $hole === 1 ? 3 : 4], range(1, 18)
        )];
    }

    private function configure(): void
    {
        Sanctum::actingAs($this->admin);
        $this->putJson($this->path('configuration'), $this->pars())->assertOk();
    }

    private function ready(): array
    {
        $this->configure();
        $this->postJson($this->path('freeze'))->assertOk();

        return array_column($this->postJson($this->path('scorecards'))->assertOk()->json('data.scorecards'), 'id');
    }

    private function registration(
        string $name,
        string $category = 'FIRST_SERIES',
        string $status = 'CONFIRMED',
        ?string $payment = null,
    ): TournamentRegistration {
        $user = User::factory()->create([
            'role' => 'PLAYER', 'status' => 'ACTIVE', 'first_name' => 'Joueur', 'last_name' => $name,
        ]);
        $cancelled = $status === 'CANCELLED';

        return TournamentRegistration::create([
            'tournament_id' => $this->event->id, 'user_id' => $user->id,
            'status' => $status, 'origin' => 'PLAYER', 'category' => $category,
            'active_key' => $cancelled ? null : 'user:'.$user->id,
            'handicap_event' => $category === 'FIRST_SERIES' ? 4 : 12,
            'cancelled_at' => $cancelled ? now() : null, 'cancelled_by' => $cancelled ? $this->admin->id : null,
            'payment_status' => $payment,
        ]);
    }
}
