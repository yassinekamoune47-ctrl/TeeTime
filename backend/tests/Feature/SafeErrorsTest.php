<?php

namespace Tests\Feature;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Route;
use PDOException;
use Tests\TestCase;

class SafeErrorsTest extends TestCase
{
    public function test_validation_and_authentication_remain_actionable_with_debug_enabled(): void
    {
        config(['app.debug' => true]);

        $this->postJson('/api/login', [])->assertUnprocessable()
            ->assertJsonPath('publicError', true)
            ->assertJsonPath('message', 'Saisissez votre adresse e-mail.')
            ->assertJsonPath('errors.email.0', 'Saisissez votre adresse e-mail.')
            ->assertJsonPath('errors.password.0', 'Saisissez votre mot de passe.')
            ->assertJsonMissingPath('trace');

        $this->getJson('/api/auth/me')->assertUnauthorized()
            ->assertJsonPath('message', 'Veuillez vous reconnecter.')
            ->assertJsonMissingPath('exception');
    }

    public function test_untrusted_http_errors_keep_status_and_retry_metadata_without_the_message(): void
    {
        config(['app.debug' => true]);
        Route::get('/api/error-rate-test', function () {
            abort(429, 'token=synthetic-private-value', ['Retry-After' => '60']);
        });

        $this->getJson('/api/error-rate-test')->assertTooManyRequests()
            ->assertHeader('Retry-After', '60')
            ->assertJsonPath('message', 'Trop de tentatives. Patientez avant de réessayer.')
            ->assertDontSee('synthetic-private-value')
            ->assertJsonMissingPath('trace');
    }

    public function test_debug_responses_and_server_log_keep_a_reference_without_sql_or_secrets(): void
    {
        $file = tempnam(sys_get_temp_dir(), 'apex-errors-');
        config(['app.debug' => true, 'logging.default' => 'single', 'logging.channels.single.path' => $file]);
        Log::forgetChannel('single');

        Route::post('/api/error-log-test/{id}', function () {
            $cause = new PDOException('SQLSTATE[23000] token=synthetic-exception-secret');
            $cause->errorInfo = ['23000', 1062, 'synthetic-driver-secret'];
            throw new QueryException('mysql', 'INSERT INTO private_table VALUES (?)', ['synthetic-binding-secret'], $cause);
        });
        Route::get('/error-web-test', function () {
            throw new \RuntimeException('synthetic-web-secret');
        });

        try {
            $response = $this->withHeaders(['Authorization' => 'Bearer synthetic-header-secret'])
                ->postJson('/api/error-log-test/synthetic-route-secret?token=synthetic-query-secret', ['password' => 'synthetic-body-secret'])
                ->assertInternalServerError()
                ->assertJsonPath('message', 'Une erreur est survenue. Veuillez réessayer.')
                ->assertJsonMissingPath('exception')->assertJsonMissingPath('trace')->assertJsonMissingPath('file');
            $reference = $response->json('reference');
            $this->assertMatchesRegularExpression('/^[a-f0-9-]{36}$/', $reference);

            $web = $this->get('/error-web-test')->assertInternalServerError()->assertSee('Veuillez réessayer.');
            $logs = file_get_contents($file);
            $this->assertSame(1, substr_count($logs, $reference));
            $this->assertStringContainsString('QueryException', $logs);
            $this->assertStringContainsString('SafeErrorsTest.php', $logs);
            $this->assertStringContainsString('23000', $logs);
            $this->assertStringContainsString('1062', $logs);
            $this->assertStringContainsString('api/error-log-test/{id}', $logs);
            foreach ([$response->getContent(), $web->getContent(), $logs] as $output) {
                $this->assertStringNotContainsString('synthetic-', $output);
                $this->assertStringNotContainsString('private_table', $output);
            }
        } finally {
            Log::channel('single')->getLogger()->close();
            Log::forgetChannel('single');
            unlink($file);
        }
    }
}
