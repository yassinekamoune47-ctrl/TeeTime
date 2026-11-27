<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('registration_email_deliveries', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('audit_event_id');
            $table->unsignedBigInteger('entry_id');
            $table->unique(['audit_event_id', 'entry_id'], 'registration_email_event_unique');
            $table->text('payload');
            $table->timestamp('queue_reserved_at')->nullable();
            $table->timestamp('attempted_at')->nullable()->index();
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('failed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('registration_email_deliveries');
    }
};
