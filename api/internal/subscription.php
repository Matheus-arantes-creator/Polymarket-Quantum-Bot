<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
// Servidor para servidor: sem sessao.
tradyn_boot(false);

$method = $_SERVER['REQUEST_METHOD'] ?? '';
if ($method !== 'GET' && $method !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$tsHeader  = (string) ($_SERVER['HTTP_X_TRADYN_TIMESTAMP'] ?? '');
$sigHeader = (string) ($_SERVER['HTTP_X_TRADYN_SIGNATURE'] ?? '');
if ($tsHeader === '' || $sigHeader === '') {
    tradyn_fail(401, 'assinatura');
}

$ts = (int) $tsHeader;
if (abs(time() - $ts) > 60) {
    tradyn_fail(401, 'assinatura');
}

if ($method === 'GET') {
    $privyUserId = trim((string) ($_GET['privy_user_id'] ?? ''));
    $signed = $tsHeader . "\n" . $privyUserId;
} else {
    $rawBody = (string) file_get_contents('php://input');
    $signed = $tsHeader . "\n" . $rawBody;
    $data = json_decode($rawBody, true);
    if (!is_array($data)) {
        tradyn_fail(422, 'invalido');
    }
    $privyUserId = trim((string) ($data['privy_user_id'] ?? ''));
}

$expected = hash_hmac('sha256', $signed, ENGINE_SHARED_SECRET);
if (!hash_equals($expected, strtolower($sigHeader))) {
    tradyn_fail(401, 'assinatura');
}

if ($privyUserId === '') {
    tradyn_fail(422, 'invalido');
}

$pdo = tradyn_pdo();
$custSt = $pdo->prepare('SELECT id FROM customers WHERE privy_user_id = ?');
$custSt->execute([$privyUserId]);
$customer = $custSt->fetch();

if (!$customer) {
    tradyn_ok(['plan' => null, 'status' => null, 'expires_at' => null]);
}

$regSt = $pdo->prepare(
    'SELECT plan_id, status, expires_at FROM registrations WHERE customer_id = ? ORDER BY id DESC LIMIT 1'
);
$regSt->execute([(int) $customer['id']]);
$reg = $regSt->fetch();

if (!$reg) {
    tradyn_ok(['plan' => null, 'status' => null, 'expires_at' => null]);
}

$status = tradyn_status($reg);
tradyn_ok([
    'plan'       => $reg['plan_id'],
    'status'     => $status,
    'expires_at' => $reg['expires_at'],
]);
