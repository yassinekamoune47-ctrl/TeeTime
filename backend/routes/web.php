<?php

use App\Http\Controllers\LeCercleUnsubscribeController;
use App\Http\Controllers\Api\GoogleAuthController;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::get('/api/auth/google', [GoogleAuthController::class, 'redirect'])->middleware('throttle:10,1');
Route::get('/api/auth/google/callback', [GoogleAuthController::class, 'callback'])->middleware('throttle:20,1');

Route::match(['GET', 'POST'], '/le-cercle/desabonnement/{user}/{version}', LeCercleUnsubscribeController::class)
    ->whereNumber('user')
    ->where('version', '[a-f0-9]{64}')
    ->middleware('throttle:30,1')
    ->name('le-cercle.unsubscribe');
