<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('application_settings', function (Blueprint $table) {
            $table->string('key')->primary();
            $table->unsignedInteger('value');
        });

        $minutes = max(1, (int) (config('sanctum.expiration') ?? 1440));
        DB::table('personal_access_tokens')->whereNull('expires_at')->orderBy('id')->chunkById(500, function ($tokens) use ($minutes) {
            foreach ($tokens as $token) {
                DB::table('personal_access_tokens')->where('id', $token->id)->whereNull('expires_at')
                    ->update(['expires_at' => Carbon::parse($token->created_at)->addMinutes($minutes)]);
            }
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('application_settings');
        // Keep explicit expiry dates when reverting the setting schema.
    }
};
