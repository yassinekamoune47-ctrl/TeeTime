<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    // Frozen values: never derive a historic migration from a mutable model.
    private const STATUSES = ['BROUILLON', 'A_VENIR', 'INSCRIPTIONS_OUVERTES', 'INSCRIPTIONS_FERMEES', 'AVANT_TOURNOI', 'EN_DIRECT', 'TERMINE', 'RESULTATS_PUBLIES', 'ARCHIVE'];

    public function up(): void
    {
        Schema::table('tournaments', function (Blueprint $table) {
            $table->text('course_name')->nullable();
            $table->dateTime('registration_opens_at')->nullable();
            $table->dateTime('registration_closes_at')->nullable();
            $table->unsignedInteger('max_participants')->nullable()->default(null)->change();
            $table->enum('status', self::STATUSES)->default('BROUILLON')->change();
        });

        Schema::create('guests', function (Blueprint $table) {
            $table->id();
            $table->string('first_name', 100);
            $table->string('last_name', 100);
            $table->enum('gender', ['MALE', 'FEMALE']);
            $table->decimal('current_handicap', 3, 1);
            $table->string('email')->nullable();
            $table->string('phone_number', 50)->nullable();
            $table->timestamps();
        });

        Schema::create('registrations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('tournament_id')->constrained()->restrictOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('guest_id')->nullable()->constrained()->restrictOnDelete();
            $table->enum('status', ['CONFIRMED', 'CANCELLED'])->default('CONFIRMED');
            $table->enum('origin', ['PLAYER', 'ADMIN', 'GUEST']);
            $table->decimal('handicap_event', 3, 1);
            $table->enum('category', ['FIRST_SERIES', 'SECOND_SERIES']);
            $table->timestamp('cancelled_at')->nullable();
            $table->foreignId('cancelled_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('active_key', 80)->nullable();
            $table->timestamps();
            $table->unique(['tournament_id', 'active_key']);
            $table->index(['tournament_id', 'status', 'category']);
            $table->index(['user_id', 'created_at']);
        });

        // SQLite needs triggers for additive CHECK constraints; MariaDB enforces CHECK directly.
        $checks = [
            'registration_identity' => '(user_id IS NULL) <> (guest_id IS NULL)',
            'registration_handicap' => 'handicap_event >= 0 AND handicap_event <= 18 AND ROUND(handicap_event, 1) = handicap_event',
            'registration_category' => "(handicap_event <= 9 AND category = 'FIRST_SERIES') OR (handicap_event >= 9.1 AND category = 'SECOND_SERIES')",
            'registration_active' => "(status = 'CONFIRMED' AND active_key IS NOT NULL AND cancelled_at IS NULL AND cancelled_by IS NULL) OR (status = 'CANCELLED' AND active_key IS NULL AND cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)",
        ];
        if (DB::getDriverName() === 'sqlite') {
            foreach ($checks as $name => $check) {
                $condition = preg_replace('/\b(user_id|guest_id|handicap_event|category|status|active_key|cancelled_at|cancelled_by)\b/', 'NEW.$1', $check);
                foreach (['INSERT', 'UPDATE'] as $operation) {
                    DB::unprepared("CREATE TRIGGER {$name}_{$operation} BEFORE {$operation} ON registrations WHEN NOT ({$condition}) BEGIN SELECT RAISE(ABORT, '{$name}'); END");
                }
            }
        } else {
            foreach ($checks as $name => $check) {
                DB::statement("ALTER TABLE registrations ADD CONSTRAINT {$name} CHECK ({$check})");
            }
        }

        Schema::create('audit_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('actor_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->string('action', 80);
            // Deliberately no subject FK: deleting an empty tournament must retain its audit trail.
            $table->string('subject_type', 40);
            $table->string('subject_id', 80);
            $table->json('metadata')->nullable();
            $table->timestamps();
            $table->index(['subject_type', 'subject_id']);
        });
    }

    public function down(): void
    {
        if (DB::table('tournaments')->where('status', 'A_VENIR')->orWhereNull('max_participants')->exists()) {
            throw new RuntimeException('Resolve new lifecycle/capacity values before rolling back; records are never rewritten automatically.');
        }
        Schema::dropIfExists('audit_events');
        Schema::dropIfExists('registrations');
        Schema::dropIfExists('guests');
        Schema::table('tournaments', function (Blueprint $table) {
            $table->dropColumn(['course_name', 'registration_opens_at', 'registration_closes_at']);
            $table->unsignedInteger('max_participants')->default(50)->change();
            $table->enum('status', array_values(array_diff(self::STATUSES, ['A_VENIR'])))->default('BROUILLON')->change();
        });
    }
};
