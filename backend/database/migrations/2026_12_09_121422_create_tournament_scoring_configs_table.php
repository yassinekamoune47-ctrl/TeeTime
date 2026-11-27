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
        Schema::create('tournament_scoring_configs', function (Blueprint $table) {
            $table->foreignId('tournament_id')->primary()->constrained('tournaments')->restrictOnDelete();
            $table->foreignId('golf_course_id')->index()->constrained('golf_courses')->restrictOnDelete();
            $table->timestamp('frozen_at')->nullable();
            $table->timestamps();

            $table->unique(['tournament_id', 'golf_course_id'], 'scoring_configs_tournament_course_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('tournament_scoring_configs') && DB::table('tournament_scoring_configs')->exists()) {
            throw new RuntimeException('Les configurations de scoring doivent être conservées.');
        }

        Schema::dropIfExists('tournament_scoring_configs');
    }
};
