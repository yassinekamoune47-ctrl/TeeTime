<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_subscriptions', function (Blueprint $table): void {
            $table->string('membership_title_snapshot')->nullable()->after('membership_id');
        });

        DB::table('club_subscriptions')->whereNotNull('membership_id')->orderBy('id')->chunkById(200, function ($subscriptions): void {
            foreach ($subscriptions as $subscription) {
                $title = DB::table('memberships')->where('id', $subscription->membership_id)->value('title');
                if ($title !== null) {
                    DB::table('club_subscriptions')->where('id', $subscription->id)
                        ->update(['membership_title_snapshot' => $title]);
                }
            }
        });
    }

    public function down(): void
    {
        Schema::table('club_subscriptions', function (Blueprint $table): void {
            $table->dropColumn('membership_title_snapshot');
        });
    }
};
