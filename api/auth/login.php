<?php
declare(strict_types=1);
// Área do cliente: e-mail + senha (password_hash / password_verify).
// SIWE (secp256k1 + keccak) ficou de fora. PHP e Composer não estão nesta
// máquina, então um verificador de assinatura não dava para testar no host
// compartilhado. A tabela auth_nonces permanece no schema para um SIWE futuro.
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$body = tradyn_body();
$email = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');
if ($email === '' || $password === '') {
    tradyn_fail(422, 'invalido');
}

$pdo = tradyn_pdo();
if (!tradyn_rate_ok($pdo, 'client_login', 8, 600)) {
    tradyn_fail(429, 'rate');
}

$st = $pdo->prepare('SELECT id, password_hash FROM customers WHERE email = ?');
$st->execute([$email]);
$row = $st->fetch();
$hash = is_array($row) ? (string) ($row['password_hash'] ?? '') : '';
if ($hash === '' || !password_verify($password, $hash)) {
    tradyn_fail(401, 'login');
}

session_regenerate_id(true);
$_SESSION['client_id'] = (int) $row['id'];
tradyn_ok(['csrf' => tradyn_csrf_issue('csrf_client')]);
