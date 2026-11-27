<?php

namespace App\Services;

final class TournamentTimeZone
{
    public const NAME = 'Africa/Casablanca';

    public static function metadata(): array
    {
        $zone = new \DateTimeZone(self::NAME);
        $until = now()->addYears(10)->getTimestamp();

        return [
            'until' => $until * 1000,
            'transitions' => array_map(
                fn (array $change) => [$change['ts'] * 1000, $change['offset'] * 1000],
                $zone->getTransitions(0, $until),
            ),
        ];
    }
}
