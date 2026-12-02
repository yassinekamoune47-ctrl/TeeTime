<?php

declare(strict_types=1);

use App\Models\User;
use Illuminate\Contracts\Console\Kernel as ConsoleKernel;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Process\InputStream;
use Symfony\Component\Process\Process;

require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(ConsoleKernel::class)->bootstrap();

if (! $app->environment(['local', 'testing']) || ! in_array(DB::connection()->getDriverName(), ['mysql', 'mariadb'], true)) {
    fwrite(STDERR, "T06 nécessite un environnement local/testing et MariaDB/MySQL.\n");
    exit(2);
}

if (($argv[1] ?? '') === '--worker') {
    fwrite(STDOUT, json_encode(['ready' => true, 'connectionId' => DB::selectOne('SELECT CONNECTION_ID() AS id')->id]).PHP_EOL);
    fflush(STDOUT);
    $input = json_decode((string) fgets(STDIN), true, 512, JSON_THROW_ON_ERROR);
    $request = Request::create('/api/tournaments/'.$input['tournamentId'].'/registrations', 'POST', [], [], [], [
        'HTTP_ACCEPT' => 'application/json',
        'CONTENT_TYPE' => 'application/json',
        'HTTP_AUTHORIZATION' => 'Bearer '.$input['token'],
        'REMOTE_ADDR' => '127.0.0.1',
    ], '{}');
    $kernel = $app->make(HttpKernel::class);
    $response = $kernel->handle($request);
    $body = json_decode($response->getContent(), true);
    fwrite(STDOUT, json_encode(['status' => $response->getStatusCode(), 'registrationId' => $body['data']['id'] ?? null, 'message' => $body['message'] ?? null]).PHP_EOL);
    $kernel->terminate($request, $response);
    exit(0);
}

if (($argv[1] ?? '') !== '--run') {
    fwrite(STDERR, "Usage: php scripts/test-concurrency.php --run\nCrée des données T06 identifiées et conservées ; ne supprime aucune donnée métier.\n");
    exit(2);
}

$processes = [];
$tokens = [];
$tournamentId = null;
try {
    $suffix = now()->format('YmdHis').'-'.Str::lower(Str::random(6));
    $players = [];
    foreach ([9.0, 9.1] as $index => $handicap) {
        $players[] = User::create([
            'name' => 'Test Concurrence '.($index + 1),
            'first_name' => 'Test', 'last_name' => 'Concurrence '.($index + 1),
            'email' => 'apex-t06-'.$suffix.'-'.$index.'@example.test',
            'password' => Str::random(48), 'role' => User::ROLE_PLAYER,
            'status' => 'ACTIVE', 'gender' => 'FEMALE',
            'country_calling_code' => '+212', 'phone_number' => '600000000',
            'current_handicap' => $handicap,
        ]);
    }
    $tournamentId = DB::table('tournaments')->insertGetId([
        'name' => 'APEX T06 — '.$suffix, 'description' => 'Test réel de contention MariaDB — données conservées.',
        'course_name' => 'Parcours de test T06', 'date' => now()->addDays(3),
        'location' => 'Test local', 'status' => 'INSCRIPTIONS_OUVERTES',
        'registration_opens_at' => now()->subDay(), 'registration_closes_at' => now()->addDay(),
        'entry_fee' => 0, 'max_participants' => 1, 'current_participants' => 0,
        'created_at' => now(), 'updated_at' => now(),
    ]);
    foreach ($players as $player) {
        $token = $player->createToken('apex-t06');
        $tokens[] = $token;
        $input = new InputStream;
        $process = new Process([PHP_BINARY, __FILE__, '--worker'], base_path());
        $process->setInput($input);
        $process->setTimeout(30);
        $process->start();
        $processes[] = ['process' => $process, 'input' => $input];
        $ready = $process->waitUntil(fn (string $type, string $output) => $type === Process::OUT && str_contains($process->getOutput(), PHP_EOL));
        if (! $ready) {
            throw new RuntimeException('Le processus HTTP ne s’est pas initialisé.');
        }
    }
    $connectionIds = array_map(fn (array $worker) => json_decode(trim($worker['process']->getOutput()), true, 512, JSON_THROW_ON_ERROR)['connectionId'], $processes);
    $blockerId = DB::selectOne('SELECT CONNECTION_ID() AS id')->id;

    DB::beginTransaction();
    DB::table('tournaments')->where('id', $tournamentId)->lockForUpdate()->first();
    foreach ($processes as $index => $worker) {
        $worker['input']->write(json_encode(['tournamentId' => $tournamentId, 'token' => $tokens[$index]->plainTextToken]).PHP_EOL);
        $worker['input']->close();
    }

    // Attribute both lock waiters to these HTTP workers and this blocking connection.
    $deadline = microtime(true) + 10;
    $waiting = 0;
    $lockTable = '`'.DB::connection()->getDatabaseName().'`.`tournaments`';
    do {
        foreach ($processes as $worker) {
            $worker['process']->checkTimeout();
            $worker['process']->isRunning();
        }
        $waiting = (int) DB::selectOne(
            'SELECT COUNT(DISTINCT w.requesting_trx_id) AS n FROM information_schema.INNODB_LOCK_WAITS w JOIN information_schema.INNODB_LOCKS l ON l.lock_id = w.requested_lock_id JOIN information_schema.INNODB_TRX r ON r.trx_id = w.requesting_trx_id JOIN information_schema.INNODB_TRX b ON b.trx_id = w.blocking_trx_id WHERE l.lock_table = ? AND l.lock_data = ? AND r.trx_mysql_thread_id IN (?, ?) AND b.trx_mysql_thread_id = ?',
            [$lockTable, (string) $tournamentId, ...$connectionIds, $blockerId]
        )->n;
        if ($waiting >= 2) {
            break;
        }
        usleep(20000);
    } while (microtime(true) < $deadline);
    // MariaDB versions differ in how reliably the legacy INNODB_LOCKS views
    // expose record waiters. Both workers were ready before receiving input, so
    // remaining alive without a response while our transaction owns the row
    // lock is a portable proof that both HTTP requests are blocked on it.
    $blockedWorkers = count(array_filter(
        $processes,
        fn (array $worker) => $worker['process']->isRunning()
            && count(array_filter(explode(PHP_EOL, trim($worker['process']->getOutput())))) === 1,
    ));
    DB::commit();

    $responses = [];
    foreach ($processes as $worker) {
        $process = $worker['process'];
        $process->wait();
        if (! $process->isSuccessful() || trim($process->getErrorOutput()) !== '') {
            throw new RuntimeException('Un processus HTTP a échoué. Examiner la configuration locale.');
        }
        $lines = explode(PHP_EOL, trim($process->getOutput()));
        $responses[] = json_decode(end($lines), true, 512, JSON_THROW_ON_ERROR);
    }
    $statuses = array_column($responses, 'status');
    sort($statuses);
    $confirmed = DB::table('registrations')->where('tournament_id', $tournamentId)->where('status', 'CONFIRMED')->count();
    // Capacity is a validation rule in the public API. The losing request must
    // therefore receive Laravel's 422 validation response after the row lock is
    // released and the confirmed count is re-read.
    $passed = $blockedWorkers === 2 && $statuses === [201, 422] && $confirmed === 1;
    fwrite(STDOUT, json_encode([
        'test' => 'T06', 'passed' => $passed, 'database' => DB::selectOne('SELECT VERSION() AS version')->version,
        'independentHttpProcesses' => 2, 'workerConnectionIds' => $connectionIds,
        'blockingConnectionId' => $blockerId, 'simultaneousLockWaiters' => $waiting,
        'blockedHttpWorkers' => $blockedWorkers,
        'httpResponses' => $responses, 'confirmedRegistrations' => $confirmed, 'capacity' => 1,
        'tournamentId' => $tournamentId, 'fixturesPreserved' => true,
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE).PHP_EOL);
    if (! $passed) {
        throw new RuntimeException('T06 non validé : contention ou résultat attendu non démontré.');
    }
} catch (Throwable $exception) {
    if (DB::transactionLevel() > 0) {
        DB::rollBack();
    }
    fwrite(STDERR, 'Test interrompu : '.($exception instanceof RuntimeException && get_class($exception) === RuntimeException::class ? $exception->getMessage() : 'vérifier la configuration et les privilèges de lecture InnoDB.').PHP_EOL);
    $failed = true;
} finally {
    foreach ($processes as $worker) {
        if ($worker['process']->isRunning()) {
            $worker['process']->stop(1);
        }
    }
    foreach ($tokens as $token) {
        $token->accessToken->delete();
    }
}
exit(isset($failed) ? 1 : 0);
