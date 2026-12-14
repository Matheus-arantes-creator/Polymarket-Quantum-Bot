<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

tradyn_boot(false);
$pdo = tradyn_pdo();
$token = trim((string) ($_GET['token'] ?? ''));
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$ok = $token !== '' && tradyn_confirm_optin($pdo, $token, $now);
header('Content-Type: text/html; charset=utf-8');
http_response_code($ok ? 200 : 400);
echo $ok
    ? '<!doctype html><meta charset="utf-8"><title>Tradyn</title><p>E-mail confirmado. Você pode receber novidades.</p>'
    : '<!doctype html><meta charset="utf-8"><title>Tradyn</title><p>Link inválido ou já usado.</p>';
exit;
