<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('club_subscriptions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_member_id')->constrained('club_members')->restrictOnDelete();
            $table->foreignId('club_id')->constrained('clubs')->restrictOnDelete();
            $table->enum('periodicity', ['MONTHLY', 'YEARLY']);
            $table->decimal('total_price', 10, 2);
            $table->date('start_date');
            $table->date('end_date');
            $table->unsignedInteger('schedule_version')->default(1);
            $table->timestamps();
            $table->index(['club_id', 'end_date']);
            $table->index(['club_member_id', 'start_date', 'end_date']);
        });

        Schema::create('club_subscription_due_dates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_subscription_id')->constrained('club_subscriptions')->restrictOnDelete();
            $table->unsignedInteger('schedule_version');
            $table->date('due_date');
            $table->decimal('amount', 10, 2);
            $table->timestamps();
            $table->index(['club_subscription_id', 'schedule_version', 'due_date'], 'club_sub_due_schedule_idx');
        });

        Schema::create('club_subscription_revisions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('club_subscription_id')->constrained('club_subscriptions')->restrictOnDelete();
            $table->foreignId('changed_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->json('snapshot');
            $table->timestamp('created_at')->useCurrent();
            $table->index(['club_subscription_id', 'created_at'], 'club_sub_revision_history_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('club_subscription_revisions');
        Schema::dropIfExists('club_subscription_due_dates');
        Schema::dropIfExists('club_subscriptions');
    }
};
