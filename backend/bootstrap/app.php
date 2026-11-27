<?php

use App\Http\Middleware\SetLocale;
use App\Http\Middleware\PreventApiCaching;
use App\Exceptions\SafeErrors;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('api/*') ? null : '/login');
        $middleware->api(prepend: [SetLocale::class]);
        $middleware->statefulApi();
        $middleware->api(prepend: [PreventApiCaching::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->dontFlash(['newPassword', 'code', 'token', 'invite']);
        $exceptions->report(function (Throwable $error): void {
            SafeErrors::report($error);
        })->stop();
        $exceptions->render(fn (Throwable $error, Request $request) => SafeErrors::render($error, $request));
    })->create();
