<?php

return [
    'idle_minutes' => max(1, min(1440, (int) env('SESSION_IDLE_MINUTES', 30))),
    'maximum_idle_minutes' => 1440,
];
