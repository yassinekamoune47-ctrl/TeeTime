<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('competition_entries', function (Blueprint $table) {
            $table->unsignedBigInteger('user_id')->nullable()->change();
        });
        Schema::table('competition_entries', function (Blueprint $table) {
            $table->foreignId('guest_id')->nullable()->constrained()->restrictOnDelete();
            $table->unique(['tournament_id', 'guest_id']);
        });
    }

    public function down(): void
    {
        if (DB::table('competition_entries')->whereNotNull('guest_id')->exists()) {
            throw new RuntimeException('Les inscriptions des invités doivent être conservées.');
        }
        Schema::table('competition_entries', function (Blueprint $table) {
            $table->dropUnique(['tournament_id', 'guest_id']);
            $table->dropConstrainedForeignId('guest_id');
        });
        Schema::table('competition_entries', fn (Blueprint $table) => $table->unsignedBigInteger('user_id')->change());
    }
};
