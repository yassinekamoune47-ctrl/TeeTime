<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const INDEX = 'registrations_tournament_id_id_unique';

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (Schema::hasIndex('registrations', self::INDEX)
            || Schema::hasIndex('registrations', ['tournament_id', 'id'], 'unique')) {
            throw new RuntimeException('Un index de scoring existe déjà sur registrations. Vérifiez sa provenance avant de poursuivre.');
        }

        Schema::table('registrations', function (Blueprint $table) {
            $table->unique(['tournament_id', 'id'], self::INDEX);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('scorecards')) {
            throw new RuntimeException('Retirez la table scorecards avant de retirer son index de référence.');
        }

        Schema::table('registrations', function (Blueprint $table) {
            $table->dropUnique(self::INDEX);
        });
    }
};
