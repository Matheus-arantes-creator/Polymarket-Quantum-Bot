<?php
declare(strict_types=1);

require __DIR__ . '/_bootstrap.php';
require __DIR__ . '/lib/mail.php';

tradyn_boot(true);

if (empty($_SESSION['client_id'])) {
    tradyn_fail(401, 'login');
}

$pdo = tradyn_pdo();
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));

if ($method === 'GET') {
    $publicId = trim((string) ($_GET['id'] ?? ''));
    if (!preg_match('/^[a-f0-9]{32}$/', $publicId)) {
        tradyn_fail(422, 'invalido');
    }
    $order = tradyn_order_by_public($pdo, $publicId);
    if (!$order || (int) $order['customer_id'] !== (int) $_SESSION['client_id']) {
        tradyn_fail(404, 'ausente');
    }
    $public = tradyn_order_public($pdo, $order);
    try {
        $public['balance_units'] = tradyn_usdc_balance(tradyn_pay_rpc(), (string) $public['usdc'], (string) $order['from_wallet']);
    } catch (Throwable) {
        $public['balance_units'] = null;
    }
    tradyn_ok($public);
}

if ($method !== 'POST') {
    tradyn_fail(405, 'metodo');
}

if (!tradyn_rate_ok($pdo, 'order', 20, 600)) {
    tradyn_fail(429, 'rate');
}
tradyn_csrf_check('csrf_client');
$body = tradyn_body();
if (trim((string) ($body['website'] ?? '')) !== '') {
    tradyn_ok([]);
}

$action = trim((string) ($body['action'] ?? 'criar'));
if ($action === 'tx') {
    $publicId = trim((string) ($body['order_id'] ?? ''));
    $hash = strtolower(trim((string) ($body['tx_hash'] ?? '')));
    $order = tradyn_order_by_public($pdo, $publicId);
    if (!$order || (int) $order['customer_id'] !== (int) $_SESSION['client_id']) {
        tradyn_fail(404, 'ausente');
    }
    $result = tradyn_verify_hash($pdo, $order, $hash, tradyn_pay_rpc(), tradyn_pay_cfg(null), $now);
    $fresh = tradyn_order_by_id($pdo, (int) $order['id']);
    tradyn_ok([
        'status' => $result['status'],
        'reason' => $result['reason'],
        'order' => $fresh ? tradyn_order_public($pdo, $fresh) : null,
    ]);
}

$planId = trim((string) ($body['plan_id'] ?? ''));
$wallet = strtolower(trim((string) ($body['from_wallet'] ?? '')));
$lang = trim((string) ($body['language'] ?? 'pt'));
$offers = !empty($body['offers_opt_in']);
$email = strtolower(trim((string) ($body['email'] ?? '')));
if ($email !== '' && filter_var($email, FILTER_VALIDATE_EMAIL)) {
    $pdo->prepare('UPDATE customers SET email = ? WHERE id = ? AND (email IS NULL OR email = ? OR email = \'\')')
        ->execute([$email, (int) $_SESSION['client_id'], $email]);
}
$planSt = $pdo->prepare('SELECT * FROM plans WHERE id = ? AND active = 1');
$planSt->execute([$planId]);
$plan = $planSt->fetch();
if (!$plan) {
    tradyn_fail(422, 'plano');
}
$made = tradyn_create_order($pdo, (int) $_SESSION['client_id'], $plan, $wallet, $lang, $offers, $now);
if (!$made['ok']) {
    tradyn_fail(422, (string) ($made['error'] ?? 'invalido'));
}
tradyn_ok(['order' => tradyn_order_public($pdo, $made['order'])]);

function tradyn_pay_rpc(): TradynRpc
{
    $primary = defined('POLYGON_RPC_PRIMARY') ? (string) POLYGON_RPC_PRIMARY : '';
    $backup = defined('POLYGON_RPC_BACKUP') ? (string) POLYGON_RPC_BACKUP : '';
    if ($primary === '') {
        $primary = 'https://polygon-rpc.com';
    }
    if ($backup === '') {
        $backup = 'https://polygon-bor-rpc.publicnode.com';
    }
    return new TradynFailoverRpc(new TradynHttpRpc($primary), new TradynHttpRpc($backup));
}

/** @param array<string, mixed> $order */
function tradyn_order_public(PDO $pdo, array $order): array
{
    $cfg = tradyn_pay_cfg(null);
    $receiver = $cfg['receiver'];
    if (!preg_match('/^0x[a-fA-F0-9]{40}$/', $receiver)) {
        $receiver = tradyn_pay_get($pdo, 'receiving_wallet');
    }
    return [
        'order_id' => $order['public_id'],
        'plan' => $order['plan_id'],
        'price_usdc' => $order['price_usdc'],
        'from_wallet' => $order['from_wallet'],
        'receiving_wallet' => $receiver,
        'usdc' => $cfg['usdc'],
        'status' => $order['status'],
        'tx_hash' => $order['tx_hash'],
        'expires_at' => $order['expires_at'],
        'starts_at' => $order['starts_at'],
        'ends_at' => $order['ends_at'],
        'is_founder' => (int) $order['is_founder'] === 1,
    ];
}
