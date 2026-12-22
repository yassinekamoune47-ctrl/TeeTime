<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('club_subscription_payments', function (Blueprint $table) {
            // Free text shown when the method is AUTRE (e.g. "mandat", "prélèvement").
            $table->string('method_detail', 60)->nullable()->after('method');
            // Receipt or transfer slip, stored on the private "local" disk like the CIN documents.
            $table->string('attachment_path')->nullable()->after('reference');
        });
    }

    public function down(): void
    {
        Schema::table('club_subscription_payments', function (Blueprint $table) {
            $table->dropColumn(['method_detail', 'attachment_path']);
        });
    }
};
