<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tournaments', fn (Blueprint $table) => $table->dateTime('handicaps_frozen_at')->nullable());

        // Keep the recorded handicaps and categories of tournaments closed before deployment.
        $now = now();
        DB::table('tournaments')->where(function ($query) use ($now) {
            $query->whereIn('status', ['INSCRIPTIONS_FERMEES', 'AVANT_TOURNOI', 'EN_DIRECT', 'TERMINE', 'RESULTATS_PUBLIES', 'ARCHIVE'])
                ->orWhere(fn ($open) => $open->where('status', 'INSCRIPTIONS_OUVERTES')->where('registration_closes_at', '<=', $now));
        })->update(['handicaps_frozen_at' => $now]);
    }

    public function down(): void
    {
        Schema::table('tournaments', fn (Blueprint $table) => $table->dropColumn('handicaps_frozen_at'));
    }
};
