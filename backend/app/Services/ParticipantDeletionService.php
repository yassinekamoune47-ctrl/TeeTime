<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Guest;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Schema;

class ParticipantDeletionService
{
    public const HISTORY_BLOCKER = 'Ce participant possède un historique d’inscriptions. Suspendez-le pour conserver cet historique.';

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
        $tables = ['registrations', 'competition_entries'];
        $graph = $this->relationships->foreignKeys([$type]);
        $registrationIds = [];
        foreach ($tables as $table) {
            $rows = DB::table($table)->where($player ? 'user_id' : 'guest_id', $id)->orderBy('id')
                ->when($lock, fn ($query) => $query->lockForUpdate())->get();
            foreach ($rows as $row) {
                $registrationIds[$table][$row->id] = true;
                $items[] = ['type' => $table, 'id' => $row->id, 'name' => 'Tournoi #'.$row->tournament_id, 'status' => $row->status];
                $revisions[] = $row;
            }
        }

        foreach ($this->relationships->related($type, (object) $model->getAttributes(), $graph, $lock, includeJson: false) as [$table, $childId]) {
            if (isset($registrationIds[$table][$childId])) {
                continue;
            }
            if ($player && in_array($table, ['audit_events', 'notifications'], true)) {
                continue;
            }
            $blockers[] = "Données à conserver dans $table (#$childId).";
        }

        $registrationCount = count($items) - 1;
        if ($registrationCount > 0) {
            array_unshift($blockers, self::HISTORY_BLOCKER);
        }
        if ($model instanceof Guest && $model->merged_into_user_id !== null) {
            $blockers[] = 'Cet invité est conservé comme référence historique de la fusion.';
        }
        $blockers = array_values(array_unique($blockers));
        $token = hash_hmac('sha256', serialize([$actor->id, $kind, $revisions, $blockers]), config('app.key'));

        return compact('items', 'registrationCount', 'blockers', 'token', 'model');
    }

    public function delete(User $actor, string $kind, int $id, string $token): void
    {
        $deleted = DB::transaction(function () use ($actor, $kind, $id, $token): bool {
            $plan = $this->preview($actor, $kind, $id, true);
            $model = $plan['model'];
            if ($plan['registrationCount'] > 0) {
                AuditEvent::record($actor, 'participant.delete_blocked', $model, ['registrationCount' => $plan['registrationCount']]);

                return false;
            }
            throw_if($plan['blockers'], PublicApiException::class, 409, 'Ce participant est lié à des données à conserver. Consultez l’aperçu.');
            throw_unless(hash_equals($plan['token'], $token), PublicApiException::class, 409, 'Les données ont changé. Ouvrez un nouvel aperçu.');
            $hasRegistry = Schema::hasTable('test_data_markers');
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
            AuditEvent::record($actor, 'participant.delete', $model);
            $model->delete();

            return true;
        }, 3);

        throw_unless($deleted, PublicApiException::class, 409, self::HISTORY_BLOCKER);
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
