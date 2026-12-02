<?php

use App\Http\Controllers\LeCercleUnsubscribeController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::match(['GET', 'POST'], '/le-cercle/desabonnement/{user}/{version}', LeCercleUnsubscribeController::class)
    ->whereNumber('user')
    ->where('version', '[a-f0-9]{64}')
    ->middleware('throttle:30,1')
    ->name('le-cercle.unsubscribe');
