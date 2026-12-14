<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/vendor/autoload.php';

use Firebase\JWT\JWT;
use Firebase\JWT\Key;

tradyn_boot(true);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}

$pdo = tradyn_pdo();
if (!tradyn_rate_ok($pdo, 'privy_auth', 10, 60)) {
    tradyn_fail(429, 'rate');
}

$body = tradyn_body();
$accessToken = trim((string) ($body['access_token'] ?? ''));
$embeddedWalletRaw = strtolower(trim((string) ($body['embedded_wallet'] ?? '')));

if ($accessToken === '') {
    tradyn_fail(401, 'token');
}

// Validate optional embedded_wallet format.
$embeddedWallet = null;
if ($embeddedWalletRaw !== '') {
    if (!preg_match('/^0x[a-f0-9]{40}$/', $embeddedWalletRaw)) {
        tradyn_fail(422, 'invalido');
    }
    $embeddedWallet = $embeddedWalletRaw;
}

// Decode and verify the Privy access token (ES256).
JWT::$leeway = 60;
try {
    $decoded = JWT::decode($accessToken, new Key(PRIVY_VERIFICATION_KEY, 'ES256'));
} catch (Throwable) {
    tradyn_fail(401, 'token');
}

$payload = (array) $decoded;

// Validate issuer. Accept only privy.io or https://privy.io.
$iss = (string) ($payload['iss'] ?? '');
if ($iss !== 'privy.io' && $iss !== 'https://privy.io') {
    tradyn_fail(401, 'token');
}

// Validate audience.
$aud = $payload['aud'] ?? '';
if (is_array($aud)) {
    if (!in_array(PRIVY_APP_ID, $aud, true)) {
        tradyn_fail(401, 'token');
    }
} elseif ((string) $aud !== PRIVY_APP_ID) {
    tradyn_fail(401, 'token');
}

// sub is the Privy DID.
$privyUserId = (string) ($payload['sub'] ?? '');
if ($privyUserId === '' || strlen($privyUserId) > 128) {
    tradyn_fail(401, 'token');
}

// Upsert customer by privy_user_id.
try {
    $pdo->beginTransaction();
    $st = $pdo->prepare('SELECT id, embedded_wallet FROM customers WHERE privy_user_id = ? FOR UPDATE');
    $st->execute([$privyUserId]);
    $customer = $st->fetch();

    if ($customer) {
        $customerId = (int) $customer['id'];
        $walletToStore = $embeddedWallet ?? ($customer['embedded_wallet'] ?? null);
        $upd = $pdo->prepare('UPDATE customers SET embedded_wallet = ? WHERE id = ?');
        $upd->execute([$walletToStore, $customerId]);
    } else {
        $ins = $pdo->prepare('INSERT INTO customers (privy_user_id, embedded_wallet) VALUES (?, ?)');
        $ins->execute([$privyUserId, $embeddedWallet]);
        $customerId = (int) $pdo->lastInsertId();
    }
    $pdo->commit();
} catch (PDOException $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if ($e->getCode() !== '23000') {
        throw $e;
    }
    $again = $pdo->prepare('SELECT id FROM customers WHERE privy_user_id = ?');
    $again->execute([$privyUserId]);
    $existing = $again->fetch();
    if (!$existing) {
        throw $e;
    }
    $customerId = (int) $existing['id'];
}

session_regenerate_id(true);
$_SESSION['client_id'] = $customerId;

tradyn_ok(['csrf' => tradyn_csrf_issue('csrf_client')]);
