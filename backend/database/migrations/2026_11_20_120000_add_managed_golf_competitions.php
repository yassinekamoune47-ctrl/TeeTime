<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->foreignId('golf_course_id')->nullable()->constrained()->nullOnDelete();
            $table->string('competition_format', 20)->nullable();
            $table->boolean('competition_private')->default(false);
            $table->string('competition_invitation_hash')->nullable();
            $table->dateTime('ends_at')->nullable();
            $table->string('competition_state', 16)->nullable();
            $table->json('competition_rules')->nullable();
            $table->json('competition_groups')->nullable();
            $table->json('competition_results')->nullable();
        });
        Schema::create('competition_entries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->constrained()->restrictOnDelete();
            $table->ulid('reference')->unique();
            $table->string('status', 16);
            $table->decimal('handicap', 4, 1);
            $table->string('category', 80);
            $table->timestamps();
            $table->unique(['tournament_id', 'user_id']);
            $table->index(['tournament_id', 'status', 'id']);
        });
    }

    public function down(): void
    {
        if (\Illuminate\Support\Facades\DB::table('tournaments')->whereNotNull('competition_format')->exists()) {
            throw new RuntimeException('Managed competitions must be preserved.');
        }

        Schema::dropIfExists('competition_entries');
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropConstrainedForeignId('golf_course_id');
            $table->dropColumn(['competition_format', 'competition_private', 'competition_invitation_hash', 'ends_at',
                'competition_state', 'competition_rules', 'competition_groups', 'competition_results']);
        });
    }
};
