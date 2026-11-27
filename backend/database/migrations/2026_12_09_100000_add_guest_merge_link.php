<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('guests', function (Blueprint $table) {
            $table->foreignId('merged_into_user_id')->nullable()->constrained('users')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        if (DB::table('guests')->whereNotNull('merged_into_user_id')->exists()) {
            throw new RuntimeException('Les références des invités fusionnés doivent être conservées.');
        }

        Schema::table('guests', fn (Blueprint $table) => $table->dropConstrainedForeignId('merged_into_user_id'));
    }
};
