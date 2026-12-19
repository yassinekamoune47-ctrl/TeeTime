<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $duplicate = DB::table('clubs')->select('owner_id')->whereNotNull('owner_id')
            ->groupBy('owner_id')->havingRaw('COUNT(*) > 1')->first();
        if ($duplicate) {
            throw new RuntimeException('Cannot enforce one club per responsible: duplicate clubs.owner_id value '.$duplicate->owner_id.'. Resolve the assignments before retrying this migration.');
        }

        Schema::table('clubs', function (Blueprint $table) {
            $table->unique('owner_id', 'clubs_owner_id_unique');
        });
    }

    public function down(): void
    {
        Schema::table('clubs', function (Blueprint $table) {
            $table->dropUnique('clubs_owner_id_unique');
        });
    }
};
