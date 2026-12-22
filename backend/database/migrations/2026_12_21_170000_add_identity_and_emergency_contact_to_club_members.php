<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->string('cin_number', 20)->nullable()->after('gender');
            $table->date('birth_date')->nullable()->after('cin_number');
            // Paths on the private "local" disk: identity documents are never publicly served.
            $table->string('cin_front_path')->nullable()->after('address');
            $table->string('cin_back_path')->nullable()->after('cin_front_path');
            $table->string('emergency_contact_name', 120)->nullable()->after('cin_back_path');
            $table->string('emergency_contact_phone', 20)->nullable()->after('emergency_contact_name');
            $table->unique(['club_id', 'cin_number']);
        });
    }

    public function down(): void
    {
        Schema::table('club_members', function (Blueprint $table): void {
            $table->dropUnique(['club_id', 'cin_number']);
            $table->dropColumn(['cin_number', 'birth_date', 'cin_front_path', 'cin_back_path', 'emergency_contact_name', 'emergency_contact_phone']);
        });
    }
};
