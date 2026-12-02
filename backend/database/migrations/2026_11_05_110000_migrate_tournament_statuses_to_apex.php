<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * The status set as it stood when this migration was written; a later
     * migration reduces it to the MVP lifecycle.
     */
    private const STATUSES = [
        'BROUILLON',
        'INSCRIPTIONS_OUVERTES',
        'INSCRIPTIONS_FERMEES',
        'AVANT_TOURNOI',
        'EN_DIRECT',
        'TERMINE',
        'RESULTATS_PUBLIES',
        'ARCHIVE',
    ];

    /**
     * Legacy status -> APEX lifecycle status.
     */
    private const UP_MAP = [
        'PENDING' => 'BROUILLON',
        'ACTIVE' => 'INSCRIPTIONS_OUVERTES',
        'COMPLETED' => 'TERMINE',
        'CANCELED' => 'ARCHIVE',
    ];

    /**
     * APEX status -> nearest legacy status, for the rollback only.
     */
    private const DOWN_MAP = [
        'BROUILLON' => 'PENDING',
        'INSCRIPTIONS_OUVERTES' => 'ACTIVE',
        'INSCRIPTIONS_FERMEES' => 'ACTIVE',
        'AVANT_TOURNOI' => 'ACTIVE',
        'EN_DIRECT' => 'ACTIVE',
        'TERMINE' => 'COMPLETED',
        'RESULTATS_PUBLIES' => 'COMPLETED',
        'ARCHIVE' => 'CANCELED',
    ];

    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Widen first so the remapped values are accepted by the column.
        $this->setType('string', 32);
        $this->remap(self::UP_MAP);
        $this->setType('enum');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $this->setType('string', 32);
        $this->remap(self::DOWN_MAP);
        $this->setType('enum', 32, ['PENDING', 'ACTIVE', 'COMPLETED', 'CANCELED'], 'PENDING');
    }

    private function setType(string $type, ?int $length = null, ?array $values = null, ?string $default = null): void
    {
        $default ??= 'BROUILLON';
        $values ??= self::STATUSES;

        Schema::table('tournaments', function (Blueprint $table) use ($type, $length, $values, $default) {
            $column = $type === 'enum'
                ? $table->enum('status', $values)
                : $table->string('status', $length ?? 32);

            $column->default($default)->change();
        });
    }

    private function remap(array $map): void
    {
        foreach ($map as $from => $to) {
            DB::table('tournaments')->where('status', $from)->update(['status' => $to]);
        }
    }
};
