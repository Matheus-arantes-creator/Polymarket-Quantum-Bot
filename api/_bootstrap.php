<?php
declare(strict_types=1);

if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === '_bootstrap.php') {
    http_response_code(404);
    exit;
}

function tradyn_fail(int $code, string $error): never
{
    http_response_code($code);
    echo json_encode(['ok' => false, 'error' => $error], JSON_UNESCAPED_UNICODE);
    exit;
}

function tradyn_ok(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode(['ok' => true] + $data, JSON_UNESCAPED_UNICODE);
    exit;
}

function tradyn_http_host(): string
{
    $host = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
    $bare = preg_replace('/:\d+$/', '', $host);
    return is_string($bare) ? $bare : '';
}

function tradyn_host_is_admin(): bool
{
    $host = tradyn_http_host();
    if ($host === '' || $host === 'localhost' || $host === '127.0.0.1') {
        return true;
    }
    return $host === 'central-tdn.odysseusia.com';
}

function tradyn_config_path(): string
{
    $fromEnv = getenv('TRADYN_CONFIG');
    if (is_string($fromEnv) && $fromEnv !== '') {
        return $fromEnv;
    }
    $candidates = [];
    $home = getenv('HOME');
    if (is_string($home) && $home !== '') {
        $candidates[] = rtrim(str_replace('\\', '/', $home), '/') . '/tradyn-config/config.php';
    }
    $doc = str_replace('\\', '/', (string) ($_SERVER['DOCUMENT_ROOT'] ?? ''));
    if ($doc !== '') {
        $domainRoot = preg_replace('#/public_html(/.*)?$#', '', $doc);
        if (is_string($domainRoot) && $domainRoot !== '' && $domainRoot !== $doc) {
            $candidates[] = $domainRoot . '/tradyn-config/config.php';
        }
    }
    $candidates[] = dirname(__DIR__, 2) . '/tradyn-config/config.php';
    foreach ($candidates as $path) {
        if (is_file($path)) {
            return $path;
        }
    }
    return $candidates[0];
}

function tradyn_boot(bool $session, string $area = 'site'): void
{
    ini_set('display_errors', '0');
    set_exception_handler(static function (): void {
        if (!headers_sent()) {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
        }
        echo json_encode(['ok' => false, 'error' => 'servidor']);
    });

    header('Content-Type: application/json; charset=utf-8');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Frame-Options: DENY');
    header('Cache-Control: no-store');

    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    $allowed = [
        'https://tradyn.odysseusia.com',
        'https://central-tdn.odysseusia.com',
        'http://localhost:5173',
        'http://127.0.0.1:5173',
        'http://localhost:4173',
        'http://127.0.0.1:4173',
    ];
    if ($origin !== '' && in_array($origin, $allowed, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
        header('Access-Control-Allow-Headers: Content-Type, X-CSRF-Token');
        header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
    } elseif ($origin !== '') {
        tradyn_fail(403, 'origem');
    }

    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        http_response_code(204);
        exit;
    }

    $path = tradyn_config_path();
    if (!is_file($path)) {
        tradyn_fail(503, 'config');
    }
    require_once $path;
    foreach (['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS', 'LICENSE_SECRET', 'ADMIN_PASSWORD_HASH', 'POLYGONSCAN_BASE', 'PRIVY_APP_ID', 'PRIVY_VERIFICATION_KEY', 'ENGINE_SHARED_SECRET'] as $name) {
        if (!defined($name) || !is_string(constant($name)) || constant($name) === '') {
            tradyn_fail(503, 'config');
        }
    }

    $host = tradyn_http_host();
    $central = $host === 'central-tdn.odysseusia.com';
    if ($area === 'admin' && !tradyn_host_is_admin()) {
        tradyn_fail(404, 'ausente');
    }
    if ($central && $area !== 'admin') {
        tradyn_fail(404, 'ausente');
    }

    if ($session) {
        $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
        session_name($central ? 'TRADYN_CENTRAL' : 'TRADYN');
        session_set_cookie_params([
            'lifetime' => 0,
            'path' => '/',
            'secure' => $central ? true : $https,
            'httponly' => true,
            'samesite' => $central ? 'Strict' : 'Lax',
        ]);
        session_start();
    }
}

function tradyn_pdo(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=utf8mb4';
    $pdo = new PDO($dsn, DB_USER, DB_PASS, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    return $pdo;
}

function tradyn_ip(): string
{
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    return substr($ip, 0, 45);
}

function tradyn_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

function tradyn_rate_ok(PDO $pdo, string $action, int $limit, int $seconds): bool
{
    $ip = tradyn_ip();
    $cut = (new DateTimeImmutable('now', new DateTimeZone('UTC')))
        ->modify('-' . $seconds . ' seconds')
        ->format('Y-m-d H:i:s');
    $count = $pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE ip = ? AND action = ? AND hit_at >= ?');
    $count->execute([$ip, $action, $cut]);
    $hits = (int) $count->fetchColumn();
    if ($hits >= $limit) {
        return false;
    }
    $ins = $pdo->prepare('INSERT INTO rate_limits (ip, action, hit_at) VALUES (?, ?, UTC_TIMESTAMP())');
    $ins->execute([$ip, $action]);
    return true;
}

function tradyn_csrf_issue(string $slot): string
{
    if (empty($_SESSION[$slot]) || !is_string($_SESSION[$slot])) {
        $_SESSION[$slot] = bin2hex(random_bytes(32));
    }
    return $_SESSION[$slot];
}

function tradyn_csrf_check(string $slot): void
{
    $sent = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '';
    $known = $_SESSION[$slot] ?? '';
    if (!is_string($known) || $known === '' || !is_string($sent) || !hash_equals($known, $sent)) {
        tradyn_fail(403, 'csrf');
    }
}

function tradyn_setting(PDO $pdo, string $key): string
{
    $st = $pdo->prepare('SELECT v FROM settings WHERE k = ?');
    $st->execute([$key]);
    $value = $st->fetchColumn();
    return is_string($value) ? $value : '';
}

function tradyn_license(string $wallet, string $plan, string $expiresIso): string
{
    $payload = strtolower($wallet) . '|' . $plan . '|' . $expiresIso;
    return 'TRDN-' . strtoupper(hash_hmac('sha256', $payload, LICENSE_SECRET));
}

function tradyn_status(array $row): string
{
    $status = (string) ($row['status'] ?? '');
    if ($status === 'ativo' && !empty($row['expires_at'])) {
        $exp = strtotime((string) $row['expires_at'] . ' UTC');
        if ($exp !== false && $exp < time()) {
            return 'expirado';
        }
    }
    return $status;
}

function tradyn_log(PDO $pdo, string $action, ?int $registrationId, string $detail): void
{
    $st = $pdo->prepare('INSERT INTO admin_log (action, registration_id, detail, ip) VALUES (?, ?, ?, ?)');
    $st->execute([$action, $registrationId, substr($detail, 0, 255), tradyn_ip()]);
}
