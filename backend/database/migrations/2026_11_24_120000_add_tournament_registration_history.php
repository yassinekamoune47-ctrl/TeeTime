<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->boolean('has_registration_history')->default(false);
        });

        foreach (['registrations', 'competition_entries'] as $table) {
            DB::table('tournaments')->whereIn('id', DB::table($table)->select('tournament_id'))
                ->update(['has_registration_history' => true]);
        }

        DB::table('audit_events')->whereIn('action', ['registration.create', 'registration.manual_add', 'registration.cancel', 'competition.register'])
            ->select(['id', 'metadata'])->chunkById(500, function ($events) {
                $ids = $events->map(fn ($event) => json_decode($event->metadata ?? 'null', true)['tournamentId'] ?? null)
                    ->filter()->unique()->values();
                DB::table('tournaments')->whereIn('id', $ids)->update(['has_registration_history' => true]);
            });
    }

    public function down(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn('has_registration_history');
        });
    }
};
