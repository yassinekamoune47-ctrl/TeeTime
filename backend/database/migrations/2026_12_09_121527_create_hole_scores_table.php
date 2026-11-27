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
        Schema::create('hole_scores', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id');
            $table->foreignId('scorecard_id');
            $table->foreignId('tournament_scoring_hole_id');
            $table->unsignedSmallInteger('strokes');
            $table->unsignedInteger('version')->default(1);
            $table->foreignId('recorded_by')->index()->constrained('users')->restrictOnDelete();
            $table->foreignId('updated_by')->nullable()->index()->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->unique(['scorecard_id', 'tournament_scoring_hole_id'], 'hole_scores_card_hole_unique');
            $table->index(['tournament_id', 'scorecard_id'], 'hole_scores_tournament_card_index');
            $table->index(['tournament_id', 'tournament_scoring_hole_id'], 'hole_scores_tournament_hole_index');
            $table->foreign(['tournament_id', 'scorecard_id'], 'hole_scores_tournament_card_foreign')
                ->references(['tournament_id', 'id'])->on('scorecards')->restrictOnDelete();
            $table->foreign(['tournament_id', 'tournament_scoring_hole_id'], 'hole_scores_tournament_hole_foreign')
                ->references(['tournament_id', 'id'])->on('tournament_scoring_holes')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Refuse a rollback of the full batch before dropping any scoring table.
        foreach (['hole_scores', 'scorecards', 'tournament_scoring_holes', 'tournament_scoring_configs', 'golf_course_holes'] as $table) {
            if (Schema::hasTable($table) && DB::table($table)->exists()) {
                throw new RuntimeException("Le retour arrière effacerait des données de scoring dans {$table}.");
            }
        }

        Schema::dropIfExists('hole_scores');
    }
};
