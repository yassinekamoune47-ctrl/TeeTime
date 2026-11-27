<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Tournament;
use App\Models\TournamentScoringConfig;
use App\Models\User;
use App\Policies\ScoringPolicy;
use App\Services\ScorecardService;
use App\Services\ScoringConfigurationService;
use App\Traits\ApiResponseTrait;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class ScorekeeperController extends Controller
{
    use ApiResponseTrait;

    public function index()
    {
        return $this->successResponse(User::where('role', User::ROLE_SCOREKEEPER)
            ->orderBy('name')->get(['id', 'name', 'status']));
    }

    public function store(Request $request)
    {
        $data = $request->validate([
            'firstName' => 'required|string|max:100',
            'lastName' => 'required|string|max:100',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => ['required', 'string', 'max:72', Password::min(12)],
        ]);

        return DB::transaction(function () use ($request, $data) {
            $keeper = User::create([
                'first_name' => $data['firstName'],
                'last_name' => $data['lastName'],
                'name' => trim($data['firstName'].' '.$data['lastName']),
                'email' => $data['email'],
                'password' => $data['password'],
                'role' => User::ROLE_SCOREKEEPER,
            ]);
            AuditEvent::record($request->user(), 'scoring.scorekeeper_created', $keeper);

            return $this->successResponse($keeper->only('id', 'name', 'status'), statusCode: 201);
        });
    }

    public static function groupId(array $group): string
    {
        return $group['groupId'] ?? hash('sha256', implode('|', [$group['round'], $group['time'], $group['hole']]));
    }

    public function promote(Request $request, User $user)
    {
        return DB::transaction(function () use ($request, $user) {
            $player = User::lockForUpdate()->findOrFail($user->id);
            throw_unless($player->isActive(), PublicApiException::class, 409, 'Réactivez le compte avant de le nommer marqueur.');
            $before = $player->normalizedRole();
            if ($before === User::ROLE_SCOREKEEPER) {
                return $this->successResponse($player->toUserDto());
            }
            throw_unless($before === User::ROLE_PLAYER, PublicApiException::class, 409, 'Seul un compte joueur peut être nommé marqueur.');
            $player->role = User::ROLE_SCOREKEEPER;
            $player->setRememberToken(bin2hex(random_bytes(30)));
            $player->save();
            $player->tokens()->delete();
            if (config('session.driver') === 'database') {
                DB::connection(config('session.connection'))->table(config('session.table'))
                    ->where('user_id', $player->id)->delete();
            }
            AuditEvent::record($request->user(), 'scoring.scorekeeper_promoted', $player, [
                'before' => $before, 'after' => User::ROLE_SCOREKEEPER,
            ]);

            return $this->successResponse($player->toUserDto());
        }, 3);
    }

    public function groups(Tournament $tournament)
    {
        return $this->successResponse(array_map(fn ($group) => [
            'groupId' => self::groupId($group),
            'round' => $group['round'],
            'time' => $group['time'],
            'hole' => $group['hole'],
            'scorekeeperUserId' => $group['scorekeeperUserId'] ?? null,
        ], $tournament->competition_groups ?? []));
    }

    public function assign(Request $request, Tournament $tournament, string $groupId, ScoringConfigurationService $configuration)
    {
        $data = $request->validate(['scorekeeperUserId' => 'present|nullable|integer|min:1']);

        return DB::transaction(function () use ($request, $tournament, $groupId, $configuration, $data) {
            $event = $configuration->mutableTournament($tournament);
            $keeperId = isset($data['scorekeeperUserId']) ? (int) $data['scorekeeperUserId'] : null;
            if ($keeperId !== null && ! User::whereKey($keeperId)->where('role', User::ROLE_SCOREKEEPER)
                ->where('status', User::STATUS_ACTIVE)->exists()) {
                throw ValidationException::withMessages(['scorekeeperUserId' => 'Choisissez un marqueur actif.']);
            }
            $groups = $event->competition_groups ?? [];
            foreach ($groups as &$group) {
                if (self::groupId($group) !== $groupId) {
                    continue;
                }
                $before = $group['scorekeeperUserId'] ?? null;
                if ($before !== $keeperId) {
                    $group['groupId'] = $groupId;
                    $group['scorekeeperUserId'] = $keeperId;
                    $event->update(['competition_groups' => $groups]);
                    AuditEvent::record($request->user(), 'scoring.scorekeeper_assigned', $event, [
                        'groupId' => $groupId, 'before' => $before, 'after' => $keeperId,
                    ]);
                }

                return $this->groups($event);
            }
            abort(404, 'Ce groupe est introuvable.');
        }, 3);
    }

    public function assignments(Request $request, ScoringPolicy $policy)
    {
        abort_unless($request->user()->normalizedRole() === User::ROLE_SCOREKEEPER, 403);
        $assignments = [];
        foreach (Tournament::where('competition_format', 'STROKE_PLAY')->whereNotNull('competition_groups')->cursor() as $event) {
            $groups = $policy->groups($event, $request->user());
            if ($groups !== []) {
                $assignments[] = ['id' => (string) $event->id, 'name' => $event->name, 'groups' => $groups];
            }
        }

        return $this->successResponse($assignments);
    }

    public function workspace(Request $request, Tournament $tournament, ScoringPolicy $policy, ScoringConfigurationService $configuration, ScorecardService $cards)
    {
        return DB::transaction(function () use ($request, $tournament, $policy, $configuration, $cards) {
            $event = Tournament::sharedLock()->findOrFail($tournament->id);
            $groups = $policy->groups($event, $request->user());
            abort_if($groups === [], 403, 'Aucun groupe ne vous est affecté pour ce tournoi.');
            $scoring = TournamentScoringConfig::whereKey($event->id)->exists() ? $configuration->show($event) : null;

            return $this->successResponse([
                'groups' => $groups, 'configuration' => $scoring,
                'cards' => $scoring ? $cards->cards($event, $request->user()) : [],
            ]);
        });
    }
}
