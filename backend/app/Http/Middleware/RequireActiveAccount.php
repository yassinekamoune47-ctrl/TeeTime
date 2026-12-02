<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RequireActiveAccount
{
    public function handle(Request $request, Closure $next): Response
    {
        if (! $request->user()->isActive()) {
            return response()->json([
                'success' => false,
                'publicError' => true,
                'code' => 'ACCOUNT_SUSPENDED',
                'message' => 'Votre compte est suspendu. Veuillez contacter l’assistance.',
            ], 403);
        }

        return $next($request);
    }
}
