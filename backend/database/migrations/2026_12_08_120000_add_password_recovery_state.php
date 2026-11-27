<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('password_reset_tokens', function (Blueprint $table) {
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->boolean('verified')->default(false);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('password_recovered_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('password_recovered_at'));
        Schema::table('password_reset_tokens', fn (Blueprint $table) => $table->dropColumn(['attempts', 'verified']));
    }
};
