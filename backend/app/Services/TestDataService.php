<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class TestDataService
{
    public const TYPES = [
        'tournaments', 'users', 'registrations', 'reservations', 'golf_courses',
        'competition_entries', 'results', 'groups', 'clubs', 'guests', 'time_slots',
        'memberships', 'membership_requests', 'products', 'product_variants', 'notifications',
    ];

    private const JSON_FIELDS = ['results' => 'competition_results', 'groups' => 'competition_groups'];

    public function record(string $type, int $id, bool $lock = false): ?object
    {
        $query = DB::table($this->table($type))->where('id', $id);
        $row = $query->when($lock, fn ($query) => $query->lockForUpdate())->first();
        $field = self::JSON_FIELDS[$type] ?? null;

        return $row && (! $field || $this->jsonRows($row, $field)) ? $row : null;
    }

    public function describe(string $type, int $id, ?object $row): array
    {
        $name = $row->name ?? $row->title ?? $row->reference ?? null;
        if (! $name && isset($row->first_name)) {
            $name = trim($row->first_name.' '.($row->last_name ?? ''));
        }

        $info = ['type' => $type, 'id' => $id, 'name' => $name ?: '#'.$id, 'createdAt' => $row->created_at ?? null, 'exists' => $row !== null];
        $context = [];
        foreach (['tournament_id' => 'Tournoi', 'user_id' => 'Compte', 'guest_id' => 'Invité', 'golf_course_id' => 'Parcours', 'club_id' => 'Club'] as $column => $label) {
            if (isset($row->{$column})) {
                $context[] = $label.' #'.$row->{$column};
            }
        }
        $info['context'] = $context;
        if ($row && isset(self::JSON_FIELDS[$type])) {
            $info['count'] = count($this->jsonRows($row, self::JSON_FIELDS[$type]));
            if ($type === 'results' && $row->status === 'RESULTATS_PUBLIES') {
                $info['effect'] = 'Le statut du tournoi passera à Terminé si le tournoi est conservé.';
            }
        }

        return $info;
    }

    public function contentHash(string $type, object $row): ?string
    {
        $field = self::JSON_FIELDS[$type] ?? null;

        return hash('sha256', serialize([$row->created_at ?? null, $field ? $row->{$field} : null]));
    }

    public function protected(string $type, int $id, object $row): bool
    {
        return $type === 'users' && ($id === 37 || ! in_array(
            (new User(['role' => $row->role]))->normalizedRole(), [User::ROLE_PLAYER, User::ROLE_MANAGER], true,
        ));
    }

    public function plan(User $actor, array $ids, bool $lock = false): array
    {
        sort($ids, SORT_NUMERIC);
        $markers = DB::table('test_data_markers')->whereIn('id', $ids)->orderBy('id')
            ->when($lock, fn ($query) => $query->lockForUpdate())->get();
        abort_unless($markers->count() === count($ids), 404, 'Un marquage sélectionné est introuvable.');

        return $this->buildPlan($actor, $markers, $lock);
    }

    private function buildPlan(User $actor, \Illuminate\Support\Collection $markers, bool $lock): array
    {
        $ids = $markers->pluck('id')->all();
        $byRecord = $markers->keyBy(fn ($marker) => $this->key($marker->type, $marker->record_id));
        $graph = $this->foreignKeys($markers->pluck('type')->all());
        $items = $dependencies = $blockers = $edges = $revisions = [];

        foreach ($markers as $marker) {
            $type = $marker->type;
            $id = (int) $marker->record_id;
            $row = $this->record($type, $id, $lock);
            $item = $this->describe($type, $id, $row) + ['markerId' => $marker->id, 'isTest' => true];
            if ($row && $type === 'users' && ! $this->protected($type, $id, $row)) {
                foreach (['sessions', 'personal_access_tokens'] as $table) {
                    $artifacts = $this->credentials($table, $id)->when($lock, fn ($query) => $query->lockForUpdate())
                        ->orderBy('id')->pluck('id')->all();
                    $item['credentials'][$table] = count($artifacts);
                    $revisions[] = hash('sha256', serialize($artifacts));
                }
            }
            $items[] = $item;
            if (! $row || $this->protected($type, $id, $row) || $marker->content_hash !== $this->contentHash($type, $row)) {
                $blockers[] = "$type #$id — enregistrement absent, modifié ou protégé.";
                continue;
            }
            $revisions[] = hash('sha256', serialize($row));
            $tournamentStatus = match ($type) {
                'tournaments', 'groups', 'results' => $row->status,
                'registrations', 'competition_entries' => DB::table('tournaments')->where('id', $row->tournament_id)
                    ->when($lock, fn ($query) => $query->lockForUpdate())->value('status'),
                default => null,
            };
            if ($tournamentStatus === Tournament::STATUS_ARCHIVE) {
                $blockers[] = Tournament::ARCHIVED_MESSAGE;
                continue;
            }
            if ($type === 'tournaments') {
                $hasHistory = (bool) $row->has_registration_history;
                foreach (TournamentDeletionService::CHILDREN as $table) {
                    $hasHistory = $hasHistory || DB::table($table)->where('tournament_id', $id)
                        ->when($lock, fn ($query) => $query->lockForUpdate())->first();
                }
                if ($hasHistory) {
                    $blockers[] = TournamentDeletionService::HISTORY_BLOCKER;
                }
            }
            foreach ($this->related($type, $row, $graph, $lock) as [$childType, $childId]) {
                if (in_array($type, ['users', 'guests'], true) && in_array($childType, TournamentDeletionService::CHILDREN, true)) {
                    $blockers[] = ParticipantDeletionService::HISTORY_BLOCKER;
                }
                $child = $byRecord->get($this->key($childType, $childId));
                $selected = $child !== null;
                $dependencies[] = ['parentType' => $type, 'parentId' => $id, 'type' => $childType, 'id' => $childId, 'selected' => $selected];
                if ($selected) {
                    $edges[$marker->id][] = $child->id;
                } else {
                    $blockers[] = "$type #$id — dépendance à conserver : $childType #$childId.";
                }
            }
        }

        $order = [];
        $pending = $ids;
        while ($pending) {
            $ready = array_values(array_filter($pending, fn ($id) => ! array_intersect($pending, $edges[$id] ?? [])));
            if (! $ready) {
                $blockers[] = 'Des dépendances circulaires empêchent la suppression.';
                break;
            }
            array_push($order, ...$ready);
            $pending = array_values(array_diff($pending, $ready));
        }
        $token = hash_hmac('sha256', serialize([$actor->id, $items, $dependencies, $blockers, $revisions]), config('app.key'));

        return compact('items', 'dependencies', 'blockers', 'order', 'token');
    }

    public function delete(User $actor, array $ids, string $token): int
    {
        return DB::transaction(fn () => $this->executePlan($actor, $this->plan($actor, $ids, true), $token), 3);
    }

    private function executePlan(User $actor, array $plan, string $token): int
    {
        throw_if($plan['blockers'], PublicApiException::class, 409, 'La sélection contient des données à conserver. Consultez l’aperçu.');
        throw_unless(hash_equals($plan['token'], $token), PublicApiException::class, 409, 'La sélection ou ses dépendances ont changé. Vérifiez le nouvel aperçu.');
        $items = collect($plan['items'])->keyBy('markerId');
        foreach ($plan['order'] as $markerId) {
            $item = $items[$markerId];
            $table = $this->table($item['type']);
            $field = self::JSON_FIELDS[$item['type']] ?? null;
            $query = DB::table($table)->where('id', $item['id']);
            if ($field) {
                $query->update([$field => null, 'updated_at' => now()]);
                if ($item['type'] === 'results') {
                    $query->where('status', 'RESULTATS_PUBLIES')->update(['status' => 'TERMINE']);
                }
            } else {
                if ($item['type'] === 'users') {
                    $this->credentials('sessions', $item['id'])->delete();
                    $this->credentials('personal_access_tokens', $item['id'])->delete();
                }
                if (in_array($table, TournamentDeletionService::CHILDREN, true)) {
                    DB::table('tournaments')->where('id', $query->value('tournament_id'))
                        ->update(['has_registration_history' => true]);
                }
                $query->delete();
            }
            $this->audit($actor, 'test_data.deleted', $item['type'], $item['id']);
            if ($markerId > 0) {
                DB::table('test_data_markers')->where('id', $markerId)->delete();
            }
        }

        return count($plan['items']);
    }

    public function audit(User $actor, string $action, string $type, int $id): void
    {
        AuditEvent::create(['actor_id' => $actor->id, 'action' => $action, 'subject_type' => $type, 'subject_id' => $id]);
    }

    public function mark(User $actor, string $type, int $id, object $row): void
    {
        $key = ['type' => $type, 'record_id' => $id];
        $marker = DB::table('test_data_markers')->where($key)->lockForUpdate()->first();
        $values = ['marked_by' => $actor->id, 'content_hash' => $this->contentHash($type, $row), 'updated_at' => now()];
        if ($marker) {
            DB::table('test_data_markers')->where('id', $marker->id)->update($values);
        } else {
            DB::table('test_data_markers')->insert($key + $values + ['created_at' => now()]);
        }
        $this->audit($actor, 'test_data.marked', $type, $id);
    }

    public function inheritRegistrationMarker(User $actor, Model $tournament, Model $participant, Model $registration): void
    {
        if (! Schema::hasTable('test_data_markers')) {
            return;
        }
        foreach ([$tournament, $participant] as $model) {
            $marker = DB::table('test_data_markers')->where([
                'type' => $model->getTable(), 'record_id' => $model->getKey(),
            ])->lockForUpdate()->first();
            if (! $marker || $marker->content_hash !== $this->contentHash($model->getTable(), (object) $model->getAttributes())) {
                return;
            }
        }
        $this->mark($actor, $registration->getTable(), $registration->getKey(), (object) $registration->getAttributes());
    }

    private function table(string $type): string
    {
        return isset(self::JSON_FIELDS[$type]) ? 'tournaments' : $type;
    }

    private function key(string $type, int $id): string
    {
        return "$type:$id";
    }

    private function credentials(string $table, int $userId): \Illuminate\Database\Query\Builder
    {
        if ($table === 'sessions') {
            return DB::table($table)->where('user_id', $userId);
        }

        return DB::table($table)->where('tokenable_type', (new User)->getMorphClass())->where('tokenable_id', $userId);
    }

    private function jsonRows(object $row, string $field): array
    {
        return json_decode($row->{$field} ?? '[]', true, 512, JSON_THROW_ON_ERROR) ?? [];
    }

    public function foreignKeys(array $types): array
    {
        $parents = array_intersect($types, array_diff(self::TYPES, array_keys(self::JSON_FIELDS)));
        if (! $parents) {
            return [];
        }
        if (in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
            $keys = DB::table('information_schema.KEY_COLUMN_USAGE')
                ->whereRaw('TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_SCHEMA = DATABASE()')
                ->whereIn('REFERENCED_TABLE_NAME', $parents)
                ->orderBy('ORDINAL_POSITION')
                ->get(['TABLE_NAME', 'CONSTRAINT_NAME', 'COLUMN_NAME', 'REFERENCED_TABLE_NAME', 'REFERENCED_COLUMN_NAME'])
                ->groupBy(fn ($row) => $row->TABLE_NAME.':'.$row->CONSTRAINT_NAME);
            $graph = [];
            foreach ($keys as $key) {
                $row = $key->first();
                $graph[$row->REFERENCED_TABLE_NAME][] = [
                    $row->TABLE_NAME,
                    $key->pluck('COLUMN_NAME')->all(),
                    $key->pluck('REFERENCED_COLUMN_NAME')->all(),
                ];
            }

            return $graph;
        }
        $graph = [];
        foreach (Schema::getTableListing(schemaQualified: false) as $table) {
            foreach (Schema::getForeignKeys($table) as $key) {
                if (in_array($key['foreign_table'], $parents, true)) {
                    $graph[$key['foreign_table']][] = [$table, $key['columns'], $key['foreign_columns']];
                }
            }
        }

        return $graph;
    }

    public function related(string $type, object $row, array $graph, bool $lock, bool $includeJson = true): array
    {
        $related = [];
        foreach ($graph[$type] ?? [] as [$table, $columns, $foreignColumns]) {
            $query = DB::table($table)->when($lock, fn ($query) => $query->lockForUpdate());
            foreach ($columns as $index => $column) {
                $query->where($column, $row->{$foreignColumns[$index]});
            }
            if (! in_array($table, [...self::TYPES, 'audit_events', 'product_orders'], true)) {
                if ($query->first($columns)) {
                    $related[] = [$table, (int) $row->id];
                }
                continue;
            }
            foreach ($query->orderBy('id')->pluck('id') as $id) {
                $related[] = [$table, (int) $id];
            }
        }
        if ($includeJson && ($type === 'tournaments' || $type === 'competition_entries')) {
            $event = $type === 'tournaments' ? $row : $this->record('tournaments', $row->tournament_id, $lock);
            foreach (self::JSON_FIELDS as $kind => $field) {
                foreach ($this->jsonRows($event, $field) as $entry) {
                    if ($type === 'tournaments' || in_array((int) $row->id, array_map('intval', $entry['entryIds'] ?? []), true)) {
                        $related[] = [$kind, (int) $event->id];
                        break;
                    }
                }
            }
        }

        sort($related);

        return $related;
    }
}
