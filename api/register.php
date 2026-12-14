<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
tradyn_boot(true);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$pdo = tradyn_pdo();
if (!tradyn_rate_ok($pdo, 'register', 5, 600)) {
    tradyn_fail(429, 'rate');
}

// Require authenticated client session.
if (empty($_SESSION['client_id'])) {
    tradyn_fail(401, 'login');
}

tradyn_csrf_check('csrf_client');

$body = tradyn_body();

// Honeypot: return ok silently without writing.
if (trim((string) ($body['website'] ?? '')) !== '') {
    tradyn_ok([]);
}

$wallet = strtolower(trim((string) ($body['from_wallet'] ?? '')));
$hash   = strtolower(trim((string) ($body['tx_hash'] ?? '')));
$planId = trim((string) ($body['plan_id'] ?? ''));
$handleRaw = trim((string) ($body['x_handle'] ?? ''));

if (!preg_match('/^0x[a-f0-9]{40}$/', $wallet)) {
    tradyn_fail(422, 'invalido');
}
if (!preg_match('/^0x[a-f0-9]{64}$/', $hash)) {
    tradyn_fail(422, 'invalido');
}
if (!preg_match('/^@?[A-Za-z0-9_]{1,15}$/', $handleRaw)) {
    tradyn_fail(422, 'invalido');
}
$handle = ltrim($handleRaw, '@');
if ($handle === '' || strlen($handle) > 15) {
    tradyn_fail(422, 'invalido');
}

$planSt = $pdo->prepare('SELECT id, days, price_full, price_founder, founder_eligible FROM plans WHERE id = ? AND active = 1');
$planSt->execute([$planId]);
$plan = $planSt->fetch();
if (!$plan) {
    tradyn_fail(422, 'plano');
}

$dup = $pdo->prepare('SELECT id FROM registrations WHERE tx_hash = ?');
$dup->execute([$hash]);
if ($dup->fetch()) {
    tradyn_fail(409, 'hash_duplicado');
}

$slotsLeft = (int) tradyn_setting($pdo, 'founder_slots_left');
$founderOn = tradyn_setting($pdo, 'founder_active') === '1' && $slotsLeft > 0;
$eligible  = (int) $plan['founder_eligible'] === 1 && $plan['price_founder'] !== null;
$isFounder = $founderOn && $eligible;
$price     = $isFounder ? (float) $plan['price_founder'] : (float) $plan['price_full'];

try {
    $pdo->beginTransaction();

    // Load the authenticated customer. privy_user_id must be set.
    $custSt = $pdo->prepare('SELECT id, privy_user_id, embedded_wallet FROM customers WHERE id = ? FOR UPDATE');
    $custSt->execute([(int) $_SESSION['client_id']]);
    $customer = $custSt->fetch();
    if (!$customer || empty($customer['privy_user_id'])) {
        $pdo->rollBack();
        tradyn_fail(401, 'login');
    }
    $customerId = (int) $customer['id'];
    // embedded_wallet fica na linha do cliente. O pedido nao grava carteira embutida vinda do body.

    $upd = $pdo->prepare('UPDATE customers SET wallet = ?, x_handle = ? WHERE id = ?');
    $upd->execute([$wallet, $handle, $customerId]);

    $reg = $pdo->prepare(
        'INSERT INTO registrations (customer_id, plan_id, price_paid, is_founder, tx_hash, from_wallet, x_handle, status, ip)'
        . ' VALUES (?, ?, ?, ?, ?, ?, ?, "pendente", ?)'
    );
    $reg->execute([
        $customerId,
        $planId,
        number_format($price, 2, '.', ''),
        $isFounder ? 1 : 0,
        $hash,
        $wallet,
        $handle,
        tradyn_ip(),
    ]);
    $id = (int) $pdo->lastInsertId();
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e->getCode() === '23000') {
        $msg = $e->getMessage();
        if (str_contains($msg, 'tx_hash')) {
            tradyn_fail(409, 'hash_duplicado');
        }
        tradyn_fail(409, 'hash_duplicado');
    }
    throw $e;
}

tradyn_ok(['id' => $id]);
