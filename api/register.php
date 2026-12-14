<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
tradyn_boot(false);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$body = tradyn_body();
$pdo = tradyn_pdo();
if (!tradyn_rate_ok($pdo, 'register', 5, 600)) {
    tradyn_fail(429, 'rate');
}
if (trim((string) ($body['website'] ?? '')) !== '') {
    tradyn_ok([]);
}

$wallet = strtolower(trim((string) ($body['from_wallet'] ?? '')));
$hash = strtolower(trim((string) ($body['tx_hash'] ?? '')));
$planId = trim((string) ($body['plan_id'] ?? ''));
$handleRaw = trim((string) ($body['x_handle'] ?? ''));
$emailRaw = strtolower(trim((string) ($body['email'] ?? '')));
$password = (string) ($body['password'] ?? '');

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

$email = $emailRaw === '' ? null : $emailRaw;
if ($email !== null && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    tradyn_fail(422, 'invalido');
}
if ($password !== '' && ($email === null || strlen($password) < 8 || strlen($password) > 72)) {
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
$eligible = (int) $plan['founder_eligible'] === 1 && $plan['price_founder'] !== null;
$isFounder = $founderOn && $eligible;
$price = $isFounder ? (float) $plan['price_founder'] : (float) $plan['price_full'];

try {
    $pdo->beginTransaction();
    $byWallet = $pdo->prepare('SELECT id, email FROM customers WHERE wallet = ? FOR UPDATE');
    $byWallet->execute([$wallet]);
    $customer = $byWallet->fetch();
    if (!$customer && $email !== null) {
        $byEmail = $pdo->prepare('SELECT id, email, wallet FROM customers WHERE email = ? FOR UPDATE');
        $byEmail->execute([$email]);
        $customer = $byEmail->fetch();
        if ($customer && !empty($customer['wallet']) && strtolower((string) $customer['wallet']) !== $wallet) {
            $pdo->rollBack();
            tradyn_fail(409, 'email_em_uso');
        }
    }
    if ($email !== null) {
        $emailOwner = $pdo->prepare('SELECT id FROM customers WHERE email = ?');
        $emailOwner->execute([$email]);
        $owner = $emailOwner->fetch();
        if ($owner && (!$customer || (int) $owner['id'] !== (int) $customer['id'])) {
            $pdo->rollBack();
            tradyn_fail(409, 'email_em_uso');
        }
    }
    $hashPass = null;
    if ($password !== '') {
        $hashPass = password_hash($password, PASSWORD_DEFAULT);
        if ($hashPass === false) {
            $pdo->rollBack();
            tradyn_fail(500, 'servidor');
        }
    }
    if ($customer) {
        $customerId = (int) $customer['id'];
        $upd = $pdo->prepare('UPDATE customers SET wallet = ?, email = COALESCE(?, email), password_hash = COALESCE(?, password_hash), x_handle = ? WHERE id = ?');
        $upd->execute([$wallet, $email, $hashPass, $handle, $customerId]);
    } else {
        $ins = $pdo->prepare('INSERT INTO customers (wallet, email, password_hash, x_handle) VALUES (?, ?, ?, ?)');
        $ins->execute([$wallet, $email, $hashPass, $handle]);
        $customerId = (int) $pdo->lastInsertId();
    }
    $reg = $pdo->prepare('INSERT INTO registrations (customer_id, plan_id, price_paid, is_founder, tx_hash, from_wallet, x_handle, status, ip) VALUES (?, ?, ?, ?, ?, ?, ?, "pendente", ?)');
    $reg->execute([$customerId, $planId, number_format($price, 2, '.', ''), $isFounder ? 1 : 0, $hash, $wallet, $handle, tradyn_ip()]);
    $id = (int) $pdo->lastInsertId();
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e->getCode() === '23000') {
        $msg = $e->getMessage();
        if (str_contains($msg, 'email')) {
            tradyn_fail(409, 'email_em_uso');
        }
        tradyn_fail(409, 'hash_duplicado');
    }
    throw $e;
}

tradyn_ok(['id' => $id]);
