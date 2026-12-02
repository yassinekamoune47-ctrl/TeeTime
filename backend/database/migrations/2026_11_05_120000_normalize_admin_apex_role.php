<?php

use App\Models\User;
use Illuminate\Database\Migrations\Migration;

return new class extends Migration
{
    /**
     * users.role has no enum, so the APEX administrator has been written by hand in
     * several spellings ('Admin APEX', 'APEX Admin', 'ROLE_ADMIN_APEX').
     * This migration preserves the historical stored spelling independently of the current role.
     */
    public function up(): void
    {
        User::query()
            ->where('role', 'like', '%APEX%')
            ->where(fn ($query) => $query->where('role', '!=', 'ADMIN_APEX'))
            ->get()
            ->each(function (User $user) {
                $role = strtoupper(str_replace([' ', '-'], '_', trim((string) $user->role)));
                if (in_array($role, ['APEX_ADMIN', 'ROLE_APEX_ADMIN', 'ADMIN_APEX', 'ROLE_ADMIN_APEX'], true)) {
                    $user->forceFill(['role' => 'ADMIN_APEX'])->save();
                }
            });
    }

    public function down(): void
    {
        // Canonical values are kept: rolling back would only restore misspellings.
    }
};
