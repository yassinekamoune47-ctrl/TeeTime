<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RestrictScorekeeper
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()->normalizedRole() === User::ROLE_SCOREKEEPER) {
            abort_unless($request->routeIs('scorekeeper.*'), 403, 'Cette action est réservée aux joueurs ou aux administrateurs.');
        }

        return $next($request);
    }
}
