<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->decimal('membership_price_snapshot', 10, 2)->nullable()->after('membership_id');
            $table->unsignedSmallInteger('membership_duration_months_snapshot')->nullable()->after('membership_price_snapshot');
        });

        DB::table('club_members')->whereNotNull('membership_id')->orderBy('id')->chunkById(200, function ($members): void {
            foreach ($members as $member) {
                $plan = DB::table('memberships')->where('id', $member->membership_id)->first(['price', 'duration_months']);
                if ($plan) {
                    DB::table('club_members')->where('id', $member->id)->update([
                        'membership_price_snapshot' => $plan->price,
                        'membership_duration_months_snapshot' => $plan->duration_months,
                    ]);
                }
            }
        });
    }

    public function down(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->dropColumn(['membership_price_snapshot', 'membership_duration_months_snapshot']);
        });
    }
};
