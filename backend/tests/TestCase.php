<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        // Never read a developer's .env or use a cached live connection in tests.
        $_ENV['APP_CONFIG_CACHE'] = $_SERVER['APP_CONFIG_CACHE'] = __DIR__.'/__no_cached_configuration__.php';
        putenv('APP_CONFIG_CACHE='.$_ENV['APP_CONFIG_CACHE']);
        $app = require dirname(__DIR__).'/bootstrap/app.php';
        $app->loadEnvironmentFrom('__no_test_environment_file__');
        $app->instance(\Illuminate\Foundation\Bootstrap\LoadEnvironmentVariables::class, new class extends \Illuminate\Foundation\Bootstrap\LoadEnvironmentVariables
        {
            public function bootstrap(\Illuminate\Contracts\Foundation\Application $app)
            {
                // PHPUnit supplies the environment; do not read any environment file.
            }
        });
        $this->traitsUsedByTest = array_flip(class_uses_recursive(static::class));
        $app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();
        $app['config']->set([
            'database.default' => 'sqlite',
            'database.connections.sqlite.database' => ':memory:',
            'database.connections.sqlite.url' => null,
            'database.connections.sqlite.foreign_key_constraints' => true,
            'app.key' => 'base64:'.base64_encode(str_repeat('t', 32)),
            'app.debug' => false,
            'cache.default' => 'array',
            'session.driver' => 'array',
        ]);

        return $app;
    }
}
