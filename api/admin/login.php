<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$pdo = tradyn_pdo();
$ip = tradyn_ip();
$cut = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->modify('-15 minutes')->format('Y-m-d H:i:s');
$count = $pdo->prepare('SELECT COUNT(*) FROM rate_limits WHERE ip = ? AND action = ? AND hit_at >= ?');
$count->execute([$ip, 'admin_fail', $cut]);
if ((int) $count->fetchColumn() >= 5) {
    tradyn_fail(429, 'bloqueado');
}

$body = tradyn_body();
$password = (string) ($body['password'] ?? '');
if ($password === '' || !password_verify($password, ADMIN_PASSWORD_HASH)) {
    $ins = $pdo->prepare('INSERT INTO rate_limits (ip, action, hit_at) VALUES (?, "admin_fail", UTC_TIMESTAMP())');
    $ins->execute([$ip]);
    tradyn_fail(401, 'login');
}

$clear = $pdo->prepare('DELETE FROM rate_limits WHERE ip = ? AND action = "admin_fail"');
$clear->execute([$ip]);
session_regenerate_id(true);
$_SESSION['admin'] = true;
tradyn_log($pdo, 'login', null, 'admin');
tradyn_ok(['csrf' => tradyn_csrf_issue('csrf_admin')]);
