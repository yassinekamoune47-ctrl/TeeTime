<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Schema;

class ParticipantDeletionService
{
    public function __construct(private TestDataService $relationships) {}

    public function preview(User $actor, string $kind, int $id, bool $lock = false): array
    {
        RegistrationService::assertAdmin($actor);
        $player = $kind === 'players';
        $model = ($player ? User::query() : Guest::query())->whereKey($id)
            ->when($lock, fn ($query) => $query->lockForUpdate())->firstOrFail();
        abort_if($player && ($model->normalizedRole() !== User::ROLE_PLAYER || $model->is($actor)), 404);

        $type = $model->getTable();
        $items = [$this->relationships->describe($type, $id, (object) $model->getAttributes())];
        $blockers = [];
        $revisions = [$model->getAttributes()];
        $tables = $player ? ['registrations', 'competition_entries'] : ['registrations'];
        $graph = $this->relationships->foreignKeys([$type, ...$tables]);
        $owned = [];
        $groups = [];
        foreach ($tables as $table) {
            $rows = DB::table($table)->where($player ? 'user_id' : 'guest_id', $id)->orderBy('id')
                ->when($lock, fn ($query) => $query->lockForUpdate())->get();
            $owned[$table] = $rows->pluck('id')->all();
            foreach ($rows as $row) {
                $event = Tournament::whereKey($row->tournament_id)->when($lock, fn ($query) => $query->lockForUpdate())->firstOrFail();
                $items[] = ['type' => $table, 'id' => $row->id, 'name' => 'Tournoi #'.$row->tournament_id, 'status' => $row->status];
                $revisions[] = $row;
                if ($event->status === Tournament::STATUS_ARCHIVE) {
                    $blockers[] = Tournament::ARCHIVED_MESSAGE;
                }
                foreach ($this->relationships->related($table, $row, $graph, $lock, includeJson: false) as [$dependency]) {
                    $blockers[] = "Inscription #$row->id liée à des données à conserver dans $dependency.";
                }
                if ($table === 'competition_entries') {
                    $revisions[] = $event->getAttributes();
                    $includes = fn (array $record) => in_array((int) $row->id, array_map('intval', $record['entryIds'] ?? []), true);
                    if (collect($event->competition_results ?? [])->contains($includes)) {
                        $blockers[] = 'Cette inscription figure dans les résultats du tournoi #'.$event->id.'.';
                    }
                    $schedule = collect($event->competition_groups ?? []);
                    if ($schedule->contains($includes)) {
                        $groups[$event->id] = $schedule->map(function (array $group) use ($row, $includes) {
                            if ($includes($group)) {
                                $group['entryIds'] = array_values(array_filter($group['entryIds'], fn ($id) => (int) $id !== (int) $row->id));
                                $group['size'] = count($group['entryIds']);
                                if (! $group['entryIds']) {
                                    return null;
                                }
                            }
                            return $group;
                        })->filter(fn ($group) => $group !== null)->values()->all();
                    }
                }
            }
        }

        foreach ($this->relationships->related($type, (object) $model->getAttributes(), $graph, $lock, includeJson: false) as [$table, $childId]) {
            if (in_array($table, $tables, true) && in_array($childId, array_map('intval', $owned[$table]), true)) {
                continue;
            }
            if ($player && in_array($table, ['audit_events', 'notifications'], true)) {
                continue;
            }
            $blockers[] = "Données à conserver dans $table (#$childId).";
        }

        $registrationCount = count($items) - 1;
        $blockers = array_values(array_unique($blockers));
        $token = hash_hmac('sha256', serialize([$actor->id, $kind, $revisions, $blockers]), config('app.key'));

        return compact('items', 'registrationCount', 'blockers', 'token', 'groups', 'owned', 'model');
    }

    public function delete(User $actor, string $kind, int $id, string $token): void
    {
        DB::transaction(function () use ($actor, $kind, $id, $token) {
            $plan = $this->preview($actor, $kind, $id, true);
            throw_if($plan['blockers'], PublicApiException::class, 409, 'Ce participant est lié à des données à conserver. Consultez l’aperçu.');
            throw_unless(hash_equals($plan['token'], $token), PublicApiException::class, 409, 'Les données ont changé. Ouvrez un nouvel aperçu.');
            $model = $plan['model'];
            $hasRegistry = Schema::hasTable('test_data_markers');
            foreach ($plan['groups'] as $tournamentId => $groups) {
                Tournament::findOrFail($tournamentId)->update(['competition_groups' => $groups]);
            }
            foreach ($plan['owned'] as $table => $ids) {
                $registrations = DB::table($table)->where($kind === 'players' ? 'user_id' : 'guest_id', $id)->whereIn('id', $ids);
                DB::table('tournaments')->whereIn('id', (clone $registrations)->select('tournament_id'))
                    ->update(['has_registration_history' => true]);
                $registrations->delete();
                if ($hasRegistry) {
                    DB::table('test_data_markers')->where('type', $table)->whereIn('record_id', $ids)->delete();
                }
            }
            if ($model instanceof User) {
                $model->tokens()->delete();
                DB::table('sessions')->where('user_id', $id)->delete();
                DB::table('password_reset_tokens')->where('email', $model->email)->delete();
                $notifications = $model->notifications();
                if ($hasRegistry) {
                    DB::table('test_data_markers')->where('type', 'notifications')
                        ->whereIn('record_id', $notifications->select('id'))->delete();
                }
                $model->notifications()->delete();
                AuditEvent::where('actor_id', $id)->lockForUpdate()->eachById(function ($event) use ($id) {
                    $event->update(['actor_id' => null, 'metadata' => ($event->metadata ?? []) + ['deletedActorId' => $id]]);
                });
                $this->queueAvatarCleanup($model);
            }
            if ($hasRegistry) {
                DB::table('test_data_markers')->where(['type' => $model->getTable(), 'record_id' => $id])->delete();
            }
            AuditEvent::record($actor, 'participant.delete', $model, ['registrations' => $plan['owned']]);
            $model->delete();
        }, 3);
    }

    private function queueAvatarCleanup(User $user): void
    {
        $url = $user->avatar_url;
        if (! is_string($url) || ! preg_match('~^/storage/(avatars/[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+)$~D', $url, $match)) {
            return;
        }
        DB::afterCommit(function () use ($url, $match) {
            try {
                if (! User::where('avatar_url', $url)->exists() && ! Storage::disk('public')->delete($match[1])) {
                    logger()->warning('Could not remove deleted player avatar', ['path' => $match[1]]);
                }
            } catch (\Throwable $exception) {
                report($exception);
            }
        });
    }
}
