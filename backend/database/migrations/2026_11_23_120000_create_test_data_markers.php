<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('test_data_markers', function (Blueprint $table) {
            $table->id();
            $table->string('type', 40);
            $table->unsignedBigInteger('record_id');
            $table->unsignedBigInteger('marked_by');
            $table->string('content_hash', 64)->nullable();
            $table->timestamps();
            $table->unique(['type', 'record_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('test_data_markers');
    }
};
