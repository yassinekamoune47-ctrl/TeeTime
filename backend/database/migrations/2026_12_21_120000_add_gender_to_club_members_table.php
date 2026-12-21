<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->string('gender', 10)->nullable()->after('first_name');
        });
    }

    public function down(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->dropColumn('gender');
        });
    }
};
