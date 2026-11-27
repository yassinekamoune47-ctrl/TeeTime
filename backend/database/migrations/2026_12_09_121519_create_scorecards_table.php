<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('scorecards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id')
                ->constrained('tournament_scoring_configs', 'tournament_id')->restrictOnDelete();
            $table->foreignId('registration_id')->unique();
            $table->timestamps();

            $table->unique(['tournament_id', 'id']);
            $table->index(['tournament_id', 'registration_id'], 'scorecards_tournament_registration_index');
            $table->foreign(['tournament_id', 'registration_id'], 'scorecards_tournament_registration_foreign')
                ->references(['tournament_id', 'id'])->on('registrations')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('scorecards') && DB::table('scorecards')->exists()) {
            throw new RuntimeException('Les cartes de score doivent être conservées.');
        }

        Schema::dropIfExists('scorecards');
    }
};
