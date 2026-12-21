<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_subscriptions', function (Blueprint $table): void {
            $table->foreignId('membership_id')->nullable()->after('club_id')->constrained('memberships')->nullOnDelete();
            $table->unsignedSmallInteger('duration_months_snapshot')->nullable()->after('total_price');
        });
    }

    public function down(): void
    {
        Schema::table('club_subscriptions', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('membership_id');
            $table->dropColumn('duration_months_snapshot');
        });
    }
};
