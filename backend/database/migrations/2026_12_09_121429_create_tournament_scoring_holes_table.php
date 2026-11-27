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
        Schema::create('tournament_scoring_holes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id');
            $table->foreignId('golf_course_id');
            $table->foreignId('golf_course_hole_id');
            $table->unsignedSmallInteger('hole_number');
            $table->unsignedSmallInteger('par_at_event');
            $table->timestamps();

            $table->unique(['tournament_id', 'hole_number'], 'scoring_holes_tournament_number_unique');
            $table->unique(['tournament_id', 'golf_course_hole_id'], 'scoring_holes_tournament_source_unique');
            $table->unique(['tournament_id', 'id'], 'scoring_holes_tournament_id_unique');
            $table->index(['tournament_id', 'golf_course_id'], 'scoring_holes_tournament_course_index');
            $table->index(['golf_course_id', 'golf_course_hole_id'], 'scoring_holes_course_source_index');
            $table->foreign(['tournament_id', 'golf_course_id'], 'scoring_holes_tournament_course_foreign')
                ->references(['tournament_id', 'golf_course_id'])->on('tournament_scoring_configs')->restrictOnDelete();
            $table->foreign(['golf_course_id', 'golf_course_hole_id'], 'scoring_holes_course_source_foreign')
                ->references(['golf_course_id', 'id'])->on('golf_course_holes')->restrictOnDelete();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('tournament_scoring_holes') && DB::table('tournament_scoring_holes')->exists()) {
            throw new RuntimeException('Les trous et pars configurés pour une épreuve doivent être conservés.');
        }

        Schema::dropIfExists('tournament_scoring_holes');
    }
};
