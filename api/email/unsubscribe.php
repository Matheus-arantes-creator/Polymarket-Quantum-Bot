<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

tradyn_boot(false);
$pdo = tradyn_pdo();
$email = strtolower(trim((string) ($_GET['e'] ?? '')));
$token = trim((string) ($_GET['t'] ?? ''));
$ok = tradyn_unsubscribe($pdo, $email, $token);
header('Content-Type: text/html; charset=utf-8');
http_response_code($ok ? 200 : 400);
echo $ok
    ? '<!doctype html><meta charset="utf-8"><title>Tradyn</title><p>Pronto. Você não recebe mais ofertas. Os e-mails do seu plano continuam.</p>'
    : '<!doctype html><meta charset="utf-8"><title>Tradyn</title><p>Link inválido.</p>';
exit;
