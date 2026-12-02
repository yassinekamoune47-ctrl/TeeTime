<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('time_slots', function (Blueprint $table) {
            $table->index(['start_time', 'golf_course_id'], 'time_slots_start_course_index');
        });

        Schema::table('reservations', function (Blueprint $table) {
            $table->index('reservation_date', 'reservations_date_index');
        });
    }

    public function down(): void
    {
        Schema::table('reservations', function (Blueprint $table) {
            $table->dropIndex('reservations_date_index');
        });

        Schema::table('time_slots', function (Blueprint $table) {
            $table->dropIndex('time_slots_start_course_index');
        });
    }
};
