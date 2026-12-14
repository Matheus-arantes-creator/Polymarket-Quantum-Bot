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
$cust = $pdo->prepare('SELECT id, privy_user_id, embedded_wallet, wallet, x_handle FROM customers WHERE id = ?');
$cust->execute([$customerId]);
$customer = $cust->fetch();
if (!$customer) {
    unset($_SESSION['client_id']);
    tradyn_fail(401, 'login');
}

$st = $pdo->prepare(
    'SELECT r.id, r.plan_id, r.price_paid, r.is_founder, r.status, r.starts_at, r.expires_at'
    . ' FROM registrations r WHERE r.customer_id = ? ORDER BY r.id DESC'
);
$st->execute([$customerId]);
$rows = [];
foreach ($st->fetchAll() as $row) {
    $rows[] = [
        'id'         => (int) $row['id'],
        'plan_id'    => $row['plan_id'],
        'price_paid' => (float) $row['price_paid'],
        'starts_at'  => $row['starts_at'],
        'expires_at' => $row['expires_at'],
        'status'     => tradyn_status($row),
    ];
}

tradyn_ok([
    'csrf'            => tradyn_csrf_issue('csrf_client'),
    'privy_user_id'   => $customer['privy_user_id'],
    'embedded_wallet' => $customer['embedded_wallet'],
    'x_handle'        => $customer['x_handle'],
    'registrations'   => $rows,
]);
