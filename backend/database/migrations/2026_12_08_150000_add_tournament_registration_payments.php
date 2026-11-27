<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['registrations', 'competition_entries'] as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->string('payment_status', 24)->nullable();
                $table->decimal('payment_amount', 10, 2)->nullable();
                $table->timestamp('invited_at')->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (['registrations', 'competition_entries'] as $name) {
            if (DB::table($name)->whereNotNull('payment_status')->exists()) {
                throw new RuntimeException('Les données de suivi des paiements doivent être conservées.');
            }
        }
        foreach (['registrations', 'competition_entries'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn(['payment_status', 'payment_amount', 'invited_at']));
        }
    }
};
