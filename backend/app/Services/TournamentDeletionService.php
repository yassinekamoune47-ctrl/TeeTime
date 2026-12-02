<?php

namespace App\Services;

use App\Exceptions\PublicApiException;
use App\Models\AuditEvent;
use App\Models\Tournament;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class TournamentDeletionService
{
    public const HISTORY_BLOCKER = 'Ce tournoi a déjà reçu des inscriptions. Archivez-le pour conserver son historique.';

    public const CHILDREN = ['registrations', 'competition_entries'];

    public function __construct(private TestDataService $relationships) {}

    public function preview(User $actor, Tournament $tournament, bool $lock = false): array
    {
        $graph = $this->relationships->foreignKeys(['tournaments', ...self::CHILDREN]);
        $blockers = [];
        $rows = [];
        $items = [['type' => 'tournaments', 'id' => $tournament->id, 'name' => $tournament->name]];
        $revisions = [$tournament->getAttributes()];
        foreach ($this->relationships->related('tournaments', (object) $tournament->getAttributes(), $graph, $lock, includeJson: false) as [$table]) {
            if (! in_array($table, self::CHILDREN, true)) {
                $blockers[] = 'Le tournoi est lié à des données à conserver dans '.$table.'.';
            }
        }
        foreach (self::CHILDREN as $table) {
            $rows[$table] = DB::table($table)->where('tournament_id', $tournament->id)->orderBy('id')
                ->when($lock, fn ($query) => $query->lockForUpdate())->get();
            foreach ($rows[$table] as $row) {
                $items[] = ['type' => $table, 'id' => $row->id, 'status' => $row->status];
                $revisions[] = $row;
                foreach ($this->relationships->related($table, $row, $graph, $lock, includeJson: false) as [$dependency]) {
                    $blockers[] = 'Inscription #'.$row->id.' liée à des données à conserver dans '.$dependency.'.';
                }
            }
        }
        $blockers = array_values(array_unique($blockers));
        $registrationCount = count($items) - 1;
        if ($tournament->status === Tournament::STATUS_ARCHIVE) {
            array_unshift($blockers, Tournament::ARCHIVED_MESSAGE);
        } elseif ($registrationCount || $tournament->has_registration_history) {
            array_unshift($blockers, self::HISTORY_BLOCKER);
        }
        $token = hash_hmac('sha256', serialize([$actor->id, $revisions, $blockers]), config('app.key'));

        return compact('items', 'registrationCount', 'blockers', 'token');
    }

    public function delete(User $actor, int $id, bool $managed, string $token): void
    {
        try {
            DB::transaction(function () use ($actor, $id, $managed, $token) {
                $query = Tournament::whereKey($id);
                $managed ? $query->whereNotNull('competition_format') : $query->legacy();
                $tournament = $query->lockForUpdate()->firstOrFail();
                $plan = $this->preview($actor, $tournament, true);
                throw_if($plan['blockers'], PublicApiException::class, 409, 'Ce tournoi ne peut pas être supprimé. Consultez les éléments à conserver dans l’aperçu.');
                throw_unless(hash_equals($plan['token'], $token), PublicApiException::class, 409, 'Le tournoi ou ses inscriptions ont changé. Ouvrez un nouvel aperçu.');
                $hasRegistry = Schema::hasTable('test_data_markers');
                if ($hasRegistry) {
                    DB::table('test_data_markers')->whereIn('type', ['tournaments', 'groups', 'results'])->where('record_id', $id)->delete();
                }
                AuditEvent::record($actor, 'tournament.delete', $tournament);
                $tournament->delete();
            }, 3);
        } catch (QueryException $exception) {
            if ((int) ($exception->errorInfo[1] ?? 0) === 1451) {
                throw new PublicApiException(409, 'Ce tournoi est lié à des données à conserver.');
            }

            throw $exception;
        }
    }
}
