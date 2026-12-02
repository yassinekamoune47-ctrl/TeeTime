<?php

use Carbon\Carbon;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('tournaments')
            ->leftJoin('clubs', 'clubs.id', '=', 'tournaments.club_id')
            ->select('tournaments.id', 'tournaments.date', 'tournaments.location', 'tournaments.course_name',
                'tournaments.registration_opens_at', 'tournaments.registration_closes_at', 'clubs.name as club_name')
            ->orderBy('tournaments.id')
            ->chunk(100, function ($tournaments): void {
                foreach ($tournaments as $tournament) {
                    if (! $tournament->date) {
                        continue;
                    }

                    $eventAt = Carbon::parse($tournament->date);
                    DB::table('tournaments')->where('id', $tournament->id)->update([
                        'course_name' => $tournament->course_name ?: ($tournament->club_name ?: $tournament->location),
                        'registration_opens_at' => $tournament->registration_opens_at ?: $eventAt->copy()->subDays(30),
                        'registration_closes_at' => $tournament->registration_closes_at ?: $eventAt->copy()->subMinute(),
                    ]);
                }
            });
    }

    public function down(): void
    {
        // Data migration: derived legacy values are intentionally retained on rollback.
    }
};
