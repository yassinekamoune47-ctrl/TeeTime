<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('golf_course_holes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('golf_course_id')->constrained('golf_courses')->restrictOnDelete();
            $table->unsignedSmallInteger('hole_number');
            $table->unsignedSmallInteger('par');
            $table->timestamps();

            $table->unique(['golf_course_id', 'hole_number']);
            $table->unique(['golf_course_id', 'id'], 'golf_course_holes_course_id_unique');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasTable('golf_course_holes') && DB::table('golf_course_holes')->exists()) {
            throw new RuntimeException('Les trous de parcours renseignés doivent être conservés.');
        }

        Schema::dropIfExists('golf_course_holes');
    }
};
