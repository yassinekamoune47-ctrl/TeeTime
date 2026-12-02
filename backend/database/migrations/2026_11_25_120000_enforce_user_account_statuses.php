<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')->whereRaw("UPPER(TRIM(status)) = 'ACTIVE'")->update(['status' => 'ACTIVE']);
        DB::table('users')->whereRaw("UPPER(TRIM(status)) <> 'ACTIVE'")->update(['status' => 'SUSPENDED']);

        if (DB::getDriverName() === 'sqlite') {
            // SQLite triggers add enforcement without replacing a referenced table.
            DB::unprepared("CREATE TRIGGER users_account_status_insert BEFORE INSERT ON users
                WHEN NEW.status IS NULL OR NEW.status COLLATE BINARY NOT IN ('ACTIVE', 'SUSPENDED')
                BEGIN SELECT RAISE(ABORT, 'Statut de compte invalide.'); END");
            DB::unprepared("CREATE TRIGGER users_account_status_update BEFORE UPDATE OF status ON users
                WHEN NEW.status IS NULL OR NEW.status COLLATE BINARY NOT IN ('ACTIVE', 'SUSPENDED')
                BEGIN SELECT RAISE(ABORT, 'Statut de compte invalide.'); END");

            return;
        }

        DB::statement("ALTER TABLE users ADD CONSTRAINT users_account_status_check
            CHECK (CAST(status AS BINARY) IN ('ACTIVE', 'SUSPENDED'))");
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            DB::unprepared('DROP TRIGGER IF EXISTS users_account_status_insert');
            DB::unprepared('DROP TRIGGER IF EXISTS users_account_status_update');

            return;
        }

        $isMaria = DB::connection()->isMaria();
        DB::statement('ALTER TABLE users DROP '.($isMaria ? 'CONSTRAINT' : 'CHECK').' users_account_status_check');
    }
};
