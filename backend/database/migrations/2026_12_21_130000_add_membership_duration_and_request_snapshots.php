<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('memberships', function (Blueprint $table): void {
            $table->unsignedSmallInteger('duration_months')->nullable()->after('price');
            $table->unique(['club_id', 'duration_months'], 'memberships_club_duration_unique');
        });

        Schema::table('membership_requests', function (Blueprint $table): void {
            $table->decimal('price_snapshot', 10, 2)->nullable()->after('membership_id');
            $table->unsignedSmallInteger('duration_months')->nullable()->after('price_snapshot');
        });

        DB::table('membership_requests')->orderBy('id')->chunkById(200, function ($requests): void {
            foreach ($requests as $request) {
                $membership = DB::table('memberships')->where('id', $request->membership_id)->first(['price', 'duration_months']);
                if (! $membership) continue;
                $months = $membership->duration_months;
                if ($request->start_date && $request->end_date) {
                    $start = \Illuminate\Support\Carbon::parse($request->start_date);
                    $end = \Illuminate\Support\Carbon::parse($request->end_date);
                    $months = max(1, $start->diffInMonths($end));
                }
                DB::table('membership_requests')->where('id', $request->id)->update([
                    'price_snapshot' => $membership->price,
                    'duration_months' => $months,
                ]);
            }
        });
    }

    public function down(): void
    {
        Schema::table('membership_requests', function (Blueprint $table): void {
            $table->dropColumn(['price_snapshot', 'duration_months']);
        });

        Schema::table('memberships', function (Blueprint $table): void {
            $table->dropColumn('duration_months');
        });
    }
};
