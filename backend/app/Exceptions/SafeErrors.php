<?php

namespace App\Exceptions;

use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\QueryException;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

final class SafeErrors
{
    public const SERVER_MESSAGE = 'Une erreur est survenue. Veuillez réessayer.';

    public static function render(Throwable $error, Request $request): ?Response
    {
        $status = match (true) {
            $error instanceof ValidationException => $error->status,
            $error instanceof AuthenticationException => 401,
            $error instanceof HttpExceptionInterface => $error->getStatusCode(),
            $error instanceof HttpResponseException => $error->getResponse()->getStatusCode(),
            default => 500,
        };
        if ($status < 400) {
            return null;
        }

        $headers = [];
        if ($error instanceof HttpExceptionInterface) {
            foreach ($error->getHeaders() as $name => $value) {
                if (in_array(strtolower($name), ['allow', 'retry-after', 'x-ratelimit-limit', 'x-ratelimit-remaining'], true)) {
                    $headers[$name] = $value;
                }
            }
        }
        $headers['Cache-Control'] = 'no-store, private';

        $message = match ($status) {
            400 => 'La demande est invalide.',
            401 => 'Veuillez vous reconnecter.',
            403 => 'Vous n’avez pas accès à cette action.',
            404 => 'La ressource demandée est introuvable.',
            405 => 'Cette action est indisponible pour cette ressource.',
            409 => 'Cette action n’est plus possible. Actualisez la page et réessayez.',
            413 => 'Le fichier ou la demande est trop volumineux.',
            419 => 'Votre session a expiré. Veuillez vous reconnecter.',
            422 => 'Vérifiez les informations saisies.',
            429 => 'Trop de tentatives. Patientez avant de réessayer.',
            503 => 'Le service est temporairement indisponible. Réessayez dans un instant.',
            default => $status >= 500 ? self::SERVER_MESSAGE : 'Impossible de terminer cette demande.',
        };

        $payload = ['success' => false, 'publicError' => true, 'message' => $message];
        if ($status === 401 && $request->attributes->get('auth.session_expired')) {
            $payload['code'] = 'SESSION_EXPIRED';
            $payload['message'] = 'Votre session a expiré. Veuillez vous reconnecter.';
        } elseif ($status >= 500) {
            // Also covers HTTP exceptions that Laravel ordinarily skips when reporting.
            self::report($error, $request);
            $payload['reference'] = self::reference($request);
        } elseif ($error instanceof ValidationException) {
            $errors = self::validationFields($error->errors());
            $payload['errors'] = (object) $errors;
            if ($errors !== []) {
                $payload['message'] = reset($errors)[0];
            }
        } elseif ($error instanceof PublicApiException && self::isPublicText($error->getMessage())) {
            $payload['message'] = $error->getMessage();
        }

        if ($request->is('api', 'api/*', 'sanctum/*') || $request->expectsJson()) {
            return response()->json($payload, $status, $headers);
        }

        $reference = isset($payload['reference']) ? " Référence : {$payload['reference']}." : '';

        return response($payload['message'].$reference, $status, $headers + ['Content-Type' => 'text/plain; charset=UTF-8']);
    }

    public static function isPublicText(mixed $message): bool
    {
        return is_string($message) && $message !== '' && mb_strlen($message) <= 320
            && ! preg_match('~[\x00-\x1F]|SQLSTATE|(?:INSERT\s+INTO|SELECT\s+.+\s+FROM|UPDATE\s+.+\s+SET|DELETE\s+FROM)\b|Stack trace|(?:PDO|Query|Runtime|TypeError|Symfony|Illuminate)[\\\\\w]*Exception|(?:[A-Z]:[\\\\/]|/(?:var|home|app|srv|vendor|storage|etc|tmp|Users)/)|\bBearer\s+|(?:password|token|secret|authorization|cookie|APP_DEBUG)\s*[:=]|[\w-]+\.[\w-]+\.[\w-]{20,}~iu', $message);
    }

    public static function validationFields(array $fields): array
    {
        $errors = [];
        foreach ($fields as $field => $messages) {
            if (! is_array($messages) || ! preg_match('/\A[a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z_][a-zA-Z0-9_]*|\.\d+)*\z/', $field)) {
                continue;
            }
            $safe = array_values(array_filter($messages, self::isPublicText(...)));
            if ($safe !== []) {
                $errors[$field] = $safe;
            }
        }

        return $errors;
    }

    public static function report(Throwable $error, ?Request $request = null): void
    {
        $request ??= app()->bound('request') ? app('request') : null;
        $reported = $request?->attributes->get(self::class.'.reported', []);
        if ($reported && in_array($error, $reported, true)) {
            return;
        }
        $request?->attributes->set(self::class.'.reported', [...($reported ?? []), $error]);

        // Exception messages, trace arguments and request data may contain secrets.
        $chain = [];
        for ($cause = $error; $cause !== null && count($chain) < 4; $cause = $cause->getPrevious()) {
            $entry = ['type' => $cause::class, 'file' => $cause->getFile(), 'line' => $cause->getLine()];
            if ($cause instanceof QueryException) {
                $state = $cause->errorInfo[0] ?? null;
                $entry['sqlstate'] = is_string($state) && preg_match('/\A[A-Z0-9]{5}\z/', $state) ? $state : null;
                $entry['driver_code'] = filter_var($cause->errorInfo[1] ?? null, FILTER_VALIDATE_INT, FILTER_NULL_ON_FAILURE);
            }
            $entry['trace'] = array_map(
                fn (array $frame) => array_intersect_key($frame, array_flip(['file', 'line', 'class', 'function'])),
                array_slice($cause->getTrace(), 0, 12),
            );
            $chain[] = $entry;
        }

        $method = $request?->method();
        $context = [
            'reference' => $request ? self::reference($request) : null,
            'method' => in_array($method, ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'], true) ? $method : null,
            'route' => $request?->route()?->uri(),
            'exceptions' => $chain,
        ];
        try {
            Log::error('Application exception', $context);
        } catch (Throwable) {
            error_log('Application exception '.json_encode($context, JSON_INVALID_UTF8_SUBSTITUTE));
        }
    }

    private static function reference(Request $request): string
    {
        $key = self::class.'.reference';
        $reference = $request->attributes->get($key) ?? (string) Str::uuid();
        $request->attributes->set($key, $reference);

        return $reference;
    }
}
