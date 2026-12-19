<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('club_subscription_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_id')->constrained('clubs')->restrictOnDelete();
            $table->foreignId('club_subscription_id')->constrained('club_subscriptions')->restrictOnDelete();
            $table->foreignId('due_date_id')->nullable()->constrained('club_subscription_due_dates')->nullOnDelete();
            $table->foreignId('recorded_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->decimal('amount', 10, 2);
            $table->char('currency', 3)->default('MAD');
            $table->enum('status', ['PENDING', 'PAID'])->default('PENDING');
            $table->string('method', 40)->nullable();
            $table->string('reference', 120)->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->index(['club_id', 'status', 'paid_at'], 'club_payment_status_idx');
            $table->index(['club_subscription_id', 'created_at'], 'club_payment_subscription_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('club_subscription_payments');
    }
};
