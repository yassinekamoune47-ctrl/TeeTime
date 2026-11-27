<?php

declare(strict_types=1);

use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;

require dirname(__DIR__).'/vendor/autoload.php';
$app = require dirname(__DIR__).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();

$operation = $argv[1] ?? '';
$file = $argv[2] ?? '';
if (! in_array($operation, ['backup', 'verify', 'restore'], true) || $file === '') {
    fwrite(STDERR, "Usage: php scripts/database.php backup|verify|restore /private/path/backup.sql [--confirm-empty=database]\n");
    exit(2);
}

$handle = null;
$created = false;
try {
    $connection = DB::connection();
    $config = $connection->getConfig();
    if (! in_array($config['driver'], ['mysql', 'mariadb'], true)) {
        throw new RuntimeException('Cette procédure nécessite MariaDB ou MySQL.');
    }
    $parent = realpath(dirname($file));
    if ($parent === false || ! is_dir($parent)) {
        throw new RuntimeException('Le dossier privé de destination doit déjà exister.');
    }
    $file = $parent.DIRECTORY_SEPARATOR.basename($file);
    foreach ([public_path(), dirname(base_path()).'/frontend/public', dirname(base_path()).'/frontend/dist'] as $public) {
        $root = realpath($public);
        if ($root && str_starts_with(strtolower($file), strtolower($root.DIRECTORY_SEPARATOR))) {
            throw new RuntimeException('Une sauvegarde ne doit jamais être placée dans un dossier public.');
        }
    }

    if ($operation !== 'backup') {
        if (! is_file($file) || ! is_file($file.'.sha256')) {
            throw new RuntimeException('Sauvegarde ou empreinte SHA-256 absente.');
        }
        $expected = trim((string) file_get_contents($file.'.sha256'));
        if (! preg_match('/^[a-f0-9]{64}$/', $expected) || ! hash_equals($expected, hash_file('sha256', $file))) {
            throw new RuntimeException('Empreinte invalide : aucune restauration exécutée.');
        }
        if ($operation === 'verify') {
            fwrite(STDOUT, "Intégrité SHA-256 vérifiée. Aucune écriture en base.\n");
            exit(0);
        }
        $database = $connection->getDatabaseName();
        if (($argv[3] ?? '') !== '--confirm-empty='.$database) {
            throw new RuntimeException('Confirmer explicitement la base vide avec --confirm-empty=<nom>.');
        }
        if (DB::select('SHOW TABLES') !== []) {
            throw new RuntimeException('Restauration refusée : la base contient des tables. Aucune donnée existante ne sera remplacée.');
        }
        if (! $app->isDownForMaintenance()) {
            throw new RuntimeException('Restauration refusée hors maintenance. Arrêter aussi les workers et interdire les opérations concurrentes.');
        }
    }

    $name = $operation === 'backup' ? 'mysqldump' : 'mysql';
    $binary = getenv($operation === 'backup' ? 'MYSQLDUMP_BIN' : 'MYSQL_BIN') ?: $name;
    if ($binary === $name && PHP_OS_FAMILY === 'Windows' && is_file('C:/xampp/mysql/bin/'.$name.'.exe')) {
        $binary = 'C:/xampp/mysql/bin/'.$name.'.exe';
    }
    $command = [$binary, '--no-defaults', '--default-character-set=utf8mb4'];
    if (! empty($config['unix_socket'])) {
        $command[] = '--protocol=SOCKET';
        $command[] = '--socket='.$config['unix_socket'];
    } else {
        $command[] = '--protocol=TCP';
        $command[] = '--host='.($config['host'] ?? '127.0.0.1');
        $command[] = '--port='.($config['port'] ?? 3306);
        $caOption = PHP_VERSION_ID >= 80500 ? Pdo\Mysql::ATTR_SSL_CA : PDO::MYSQL_ATTR_SSL_CA;
        $ca = $config['options'][$caOption] ?? null;
        if ($app->environment('production') && ! $ca) {
            throw new RuntimeException('Set MYSQL_ATTR_SSL_CA for production TCP backups and restores.');
        }
        if ($ca) {
            $flavor = config('database.backup_client_flavor');
            $command[] = '--ssl-ca='.$ca;
            $command[] = match ($flavor) {
                'mysql' => '--ssl-mode=VERIFY_IDENTITY',
                'mariadb' => '--ssl-verify-server-cert',
                default => throw new RuntimeException('MYSQL_CLIENT_FLAVOR must be mysql or mariadb.'),
            };
        }
    }
    $command[] = '--user='.$config['username'];
    if ($operation === 'backup') {
        $nonTransactional = DB::select('SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = ? AND ENGINE <> ?', [$connection->getDatabaseName(), 'BASE TABLE', 'InnoDB']);
        if ($nonTransactional !== []) {
            throw new RuntimeException('Sauvegarde cohérente impossible : des tables ne sont pas InnoDB. Prévoir une sauvegarde en maintenance avec votre administrateur.');
        }
        array_push($command, '--single-transaction', '--quick', '--hex-blob', '--skip-lock-tables', '--skip-add-drop-table', '--routines', '--events');
    }
    $command[] = $connection->getDatabaseName();
    $process = new Process($command, base_path(), ['MYSQL_PWD' => (string) ($config['password'] ?? '')]);
    $process->setTimeout(600);

    if ($operation === 'backup') {
        if (file_exists($file) || file_exists($file.'.sha256')) {
            throw new RuntimeException('Destination déjà utilisée : choisir un nouveau nom.');
        }
        $handle = fopen($file, 'x+b');
        if ($handle === false) {
            throw new RuntimeException('Impossible de créer la sauvegarde.');
        }
        $created = true;
        chmod($file, 0600);
        $process->run(function (string $type, string $buffer) use (&$handle): void {
            if ($type === Process::OUT) {
                $length = strlen($buffer);
                $written = 0;
                while ($written < $length) {
                    $bytes = fwrite($handle, substr($buffer, $written));
                    if ($bytes === false || $bytes === 0) {
                        throw new RuntimeException('Écriture de la sauvegarde interrompue.');
                    }
                    $written += $bytes;
                }
            }
        });
        fclose($handle);
        $handle = null;
        if (! $process->isSuccessful() || filesize($file) === 0) {
            throw new RuntimeException('Échec de mysqldump. Vérifier les droits et le chemin MYSQLDUMP_BIN.');
        }
        if (file_put_contents($file.'.sha256', hash_file('sha256', $file).PHP_EOL, LOCK_EX) === false) {
            throw new RuntimeException('Impossible de créer l’empreinte de contrôle.');
        }
        chmod($file.'.sha256', 0600);
        $created = false;
        fwrite(STDOUT, "Sauvegarde terminée et empreinte SHA-256 créée. Conserver ces deux fichiers hors dépôt.\n");
    } else {
        $handle = fopen($file, 'rb');
        if ($handle === false) {
            throw new RuntimeException('Sauvegarde illisible.');
        }
        $process->setInput($handle);
        $process->run();
        fclose($handle);
        $handle = null;
        if (! $process->isSuccessful()) {
            throw new RuntimeException('Restauration interrompue. La base cible peut être partielle : inspecter avant toute nouvelle tentative.');
        }
        fwrite(STDOUT, "Restauration terminée. Vérifier migrations, comptes, fichiers téléversés et parcours métier avant remise en service.\n");
    }
} catch (Throwable $exception) {
    if (is_resource($handle)) {
        fclose($handle);
    }
    if ($created && is_file($file)) {
        unlink($file);
    }
    $safe = $exception instanceof RuntimeException && get_class($exception) === RuntimeException::class;
    fwrite(STDERR, ($safe ? $exception->getMessage() : 'Opération interrompue. Vérifier la connexion, les chemins et les droits locaux.').PHP_EOL);
    exit(1);
}
