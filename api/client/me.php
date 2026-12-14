<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    tradyn_fail(405, 'metodo');
}
if (empty($_SESSION['client_id'])) {
    tradyn_fail(401, 'login');
}

$pdo = tradyn_pdo();
$customerId = (int) $_SESSION['client_id'];
$cust = $pdo->prepare('SELECT id, email, wallet FROM customers WHERE id = ?');
$cust->execute([$customerId]);
$customer = $cust->fetch();
if (!$customer) {
    unset($_SESSION['client_id']);
    tradyn_fail(401, 'login');
}

$st = $pdo->prepare('SELECT r.id, r.plan_id, r.price_paid, r.is_founder, r.tx_hash, r.from_wallet, r.status, r.starts_at, r.expires_at, r.license_key, p.days FROM registrations r JOIN plans p ON p.id = r.plan_id WHERE r.customer_id = ? ORDER BY r.id DESC');
$st->execute([$customerId]);
$rows = [];
$canDownload = defined('PACKAGE_ZIP') && is_string(PACKAGE_ZIP) && PACKAGE_ZIP !== '' && is_file(PACKAGE_ZIP);
$download = false;
foreach ($st->fetchAll() as $row) {
    $view = tradyn_status($row);
    if ($view === 'ativo') {
        $download = $canDownload;
    }
    $rows[] = [
        'id' => (int) $row['id'],
        'plan_id' => $row['plan_id'],
        'days' => (int) $row['days'],
        'price_paid' => (float) $row['price_paid'],
        'is_founder' => (int) $row['is_founder'] === 1,
        'tx_hash' => $row['tx_hash'],
        'from_wallet' => $row['from_wallet'],
        'status' => $view,
        'starts_at' => $row['starts_at'],
        'expires_at' => $row['expires_at'],
        'license_key' => $view === 'ativo' ? $row['license_key'] : null,
    ];
}

tradyn_ok([
    'email' => $customer['email'],
    'wallet' => $customer['wallet'],
    'csrf' => tradyn_csrf_issue('csrf_client'),
    'download' => $download,
    'registrations' => $rows,
]);
