<?php

return [
    'expiring_soon_days' => max(1, (int) env('CLUB_SUBSCRIPTIONS_EXPIRING_SOON_DAYS', 30)),
];
