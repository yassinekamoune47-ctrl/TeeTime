<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('le_cercle_subscribed_at')->nullable();
        });

        Schema::table('notifications', function (Blueprint $table) {
            $table->foreignId('user_id')->nullable()->change();
            $table->string('announcement_key', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        if (DB::table('notifications')->whereNull('user_id')->exists()) {
            throw new \RuntimeException('Le Cercle announcements must be preserved before reverting this migration.');
        }

        Schema::table('notifications', function (Blueprint $table) {
            $table->dropUnique(['announcement_key']);
            $table->dropColumn('announcement_key');
            $table->foreignId('user_id')->nullable(false)->change();
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('le_cercle_subscribed_at');
        });
    }
};
