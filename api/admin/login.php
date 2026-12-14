<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/totp.php';
tradyn_boot(true, 'admin');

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

$code = (string) ($body['code'] ?? '');
$state = tradyn_totp_read();
if ($state === null || !$state['confirmed']) {
    if ($code === '') {
        $fresh = tradyn_totp_begin();
        $payload = ['setup' => true, 'otpauth_url' => $fresh['url']];
        if ($fresh['codes'] !== []) {
            $payload['recovery_codes'] = $fresh['codes'];
        }
        tradyn_ok($payload);
    }
    $pending = tradyn_totp_read();
    if ($pending === null || !tradyn_totp_ok($pending['secret'], $code)) {
        $ins = $pdo->prepare('INSERT INTO rate_limits (ip, action, hit_at) VALUES (?, "admin_fail", UTC_TIMESTAMP())');
        $ins->execute([$ip]);
        tradyn_fail(401, 'codigo');
    }
    tradyn_totp_confirm();
} elseif (!tradyn_totp_ok($state['secret'], $code) && !tradyn_totp_use_recovery($code)) {
    $ins = $pdo->prepare('INSERT INTO rate_limits (ip, action, hit_at) VALUES (?, "admin_fail", UTC_TIMESTAMP())');
    $ins->execute([$ip]);
    tradyn_fail(401, 'codigo');
}

$clear = $pdo->prepare('DELETE FROM rate_limits WHERE ip = ? AND action = "admin_fail"');
$clear->execute([$ip]);
session_regenerate_id(true);
$_SESSION['admin'] = true;
tradyn_log($pdo, 'login', null, 'admin');
tradyn_ok(['csrf' => tradyn_csrf_issue('csrf_admin')]);
