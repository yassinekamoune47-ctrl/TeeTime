<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public $withinTransaction = false;

    private const USER_INDEX = 'competition_entries_tournament_id_user_id_unique';

    private const GUEST_INDEX = 'competition_entries_tournament_id_guest_id_unique';

    private const CARD_SOURCE = '(registration_id IS NOT NULL AND competition_entry_id IS NULL AND `round` IS NULL)
        OR (registration_id IS NULL AND competition_entry_id IS NOT NULL AND `round` IS NOT NULL AND `round` BETWEEN 1 AND 20)';

    public function up(): void
    {
        $indexes = collect(Schema::getIndexes('competition_entries'))->keyBy('name');
        foreach ([self::USER_INDEX => 'user_id', self::GUEST_INDEX => 'guest_id'] as $name => $column) {
            $index = $indexes->get($name);
            if (! $index || ! $index['unique'] || $index['columns'] !== ['tournament_id', $column]) {
                throw new RuntimeException("Unexpected definition for {$name}.");
            }
        }

        if (DB::getDriverName() === 'sqlite') {
            $this->extendSqlite();
        } else {
            DB::statement("ALTER TABLE competition_entries
                ADD UNIQUE INDEX ce_tournament_id_unique (tournament_id, id),
                ADD COLUMN registration_user_id BIGINT UNSIGNED AS (CASE WHEN status <> 'CANCELLED' THEN user_id ELSE NULL END) PERSISTENT,
                ADD COLUMN registration_guest_id BIGINT UNSIGNED AS (CASE WHEN status <> 'CANCELLED' THEN guest_id ELSE NULL END) PERSISTENT,
                ADD UNIQUE INDEX ce_tournament_active_user_unique (tournament_id, registration_user_id),
                ADD UNIQUE INDEX ce_tournament_active_guest_unique (tournament_id, registration_guest_id)");
            DB::statement('ALTER TABLE scorecards
                MODIFY COLUMN registration_id BIGINT UNSIGNED NULL,
                ADD COLUMN competition_entry_id BIGINT UNSIGNED NULL,
                ADD COLUMN `round` TINYINT UNSIGNED NULL,
                ADD UNIQUE INDEX scorecards_entry_round_unique (tournament_id, competition_entry_id, `round`),
                ADD CONSTRAINT scorecards_entry_foreign FOREIGN KEY (tournament_id, competition_entry_id)
                    REFERENCES competition_entries (tournament_id, id) ON DELETE RESTRICT,
                ADD CONSTRAINT scorecards_participant_source_check CHECK ('.self::CARD_SOURCE.')');
        }

        Schema::table('competition_entries', function (Blueprint $table) {
            $table->dropUnique(self::USER_INDEX);
            $table->dropUnique(self::GUEST_INDEX);
        });
    }

    private function extendSqlite(): void
    {
        Schema::table('competition_entries', function (Blueprint $table) {
            $table->unsignedBigInteger('registration_user_id')->virtualAs("CASE WHEN status <> 'CANCELLED' THEN user_id ELSE NULL END");
            $table->unsignedBigInteger('registration_guest_id')->virtualAs("CASE WHEN status <> 'CANCELLED' THEN guest_id ELSE NULL END");
            $table->unique(['tournament_id', 'id'], 'ce_tournament_id_unique');
            $table->unique(['tournament_id', 'registration_user_id'], 'ce_tournament_active_user_unique');
            $table->unique(['tournament_id', 'registration_guest_id'], 'ce_tournament_active_guest_unique');
        });

        Schema::table('scorecards', function (Blueprint $table) {
            $table->unsignedBigInteger('registration_id')->nullable()->change();
            $table->unsignedBigInteger('competition_entry_id')->nullable();
            $table->unsignedTinyInteger('round')->nullable();
        });
        Schema::table('scorecards', function (Blueprint $table) {
            $table->unique(['tournament_id', 'competition_entry_id', 'round'], 'scorecards_entry_round_unique');
            $table->foreign(['tournament_id', 'competition_entry_id'], 'scorecards_entry_foreign')
                ->references(['tournament_id', 'id'])->on('competition_entries')->restrictOnDelete();
        });

        $condition = preg_replace('/registration_id|competition_entry_id|`round`/', 'NEW.$0', self::CARD_SOURCE);
        foreach (['INSERT', 'UPDATE'] as $operation) {
            DB::unprepared("CREATE TRIGGER scorecards_source_{$operation} BEFORE {$operation} ON scorecards
                WHEN NOT ({$condition}) BEGIN SELECT RAISE(ABORT, 'scorecards_participant_source_check'); END");
        }
        if (DB::select('PRAGMA foreign_key_check') !== []) {
            throw new RuntimeException('Invalid SQLite foreign keys after extending scorecards.');
        }
    }

    public function down(): void
    {
        throw new RuntimeException('The original schema cannot represent APEX scorecards and registration history.');
    }
};
