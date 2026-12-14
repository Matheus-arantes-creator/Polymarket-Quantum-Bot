<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true, 'admin');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    tradyn_fail(405, 'metodo');
}
if (empty($_SESSION['admin'])) {
    tradyn_fail(401, 'login');
}

$status = trim((string) ($_GET['status'] ?? ''));
$allowed = ['pendente', 'ativo', 'recusado', 'expirado'];
if ($status !== '' && !in_array($status, $allowed, true)) {
    tradyn_fail(422, 'invalido');
}

$pdo = tradyn_pdo();
$sql = 'SELECT r.*, c.email, c.privy_user_id FROM registrations r JOIN customers c ON c.id = r.customer_id';
$params = [];
if ($status === 'expirado') {
    $sql .= ' WHERE r.status = "ativo" AND r.expires_at IS NOT NULL AND r.expires_at < UTC_TIMESTAMP()';
} elseif ($status === 'ativo') {
    $sql .= ' WHERE r.status = "ativo" AND (r.expires_at IS NULL OR r.expires_at >= UTC_TIMESTAMP())';
} elseif ($status !== '') {
    $sql .= ' WHERE r.status = ?';
    $params[] = $status;
}
$sql .= ' ORDER BY r.id DESC LIMIT 200';
$st = $pdo->prepare($sql);
$st->execute($params);
$base = rtrim(POLYGONSCAN_BASE, '/');
$rows = [];
foreach ($st->fetchAll() as $row) {
    $hash = (string) $row['tx_hash'];
    $rows[] = [
        'id' => (int) $row['id'],
        'email' => $row['email'],
        'plan_id' => $row['plan_id'],
        'price_paid' => (float) $row['price_paid'],
        'is_founder' => (int) $row['is_founder'] === 1,
        'tx_hash' => $hash,
        'tx_url' => preg_match('/^0x[a-fA-F0-9]{64}$/', $hash) ? $base . '/tx/' . $hash : '',
        'from_wallet' => $row['from_wallet'],
        'x_handle' => $row['x_handle'],
        'status' => $row['status'],
        'status_view' => tradyn_status($row),
        'starts_at' => $row['starts_at'],
        'expires_at' => $row['expires_at'],
        'privy_user_id' => $row['privy_user_id'],
        'admin_note' => $row['admin_note'],
        'created_at' => $row['created_at'],
    ];
}

tradyn_ok(['registrations' => $rows, 'csrf' => tradyn_csrf_issue('csrf_admin')]);
