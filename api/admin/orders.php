<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

tradyn_boot(true, 'admin');
if (empty($_SESSION['admin'])) {
    tradyn_fail(401, 'login');
}
$pdo = tradyn_pdo();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $rows = $pdo->query(
        'SELECT o.id, o.public_id, o.plan_id, o.price_usdc, o.is_founder, o.from_wallet, o.tx_hash, o.status, o.created_at, c.email'
        . ' FROM orders o JOIN customers c ON c.id = o.customer_id ORDER BY o.id DESC LIMIT 100'
    )->fetchAll();
    $scan = defined('POLYGONSCAN_BASE') ? POLYGONSCAN_BASE : 'https://polygonscan.com';
    foreach ($rows as &$row) {
        $row['tx_url'] = $row['tx_hash'] ? $scan . '/tx/' . $row['tx_hash'] : '';
    }
    unset($row);
    tradyn_ok(['orders' => $rows, 'csrf' => tradyn_csrf_issue('csrf_admin')]);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
tradyn_csrf_check('csrf_admin');
$body = tradyn_body();
$id = (int) ($body['id'] ?? 0);
$mode = trim((string) ($body['mode'] ?? 'ativar'));
$plan = isset($body['plan_id']) ? trim((string) $body['plan_id']) : null;
if ($mode === 'plano') {
    $mode = 'ativar';
}
if (!in_array($mode, ['ativar', 'reembolso'], true)) {
    tradyn_fail(422, 'invalido');
}
$result = tradyn_admin_activate($pdo, $id, $plan, new DateTimeImmutable('now', new DateTimeZone('UTC')), $mode);
if (!$result['ok']) {
    tradyn_fail(422, (string) ($result['error'] ?? 'invalido'));
}
tradyn_ok([]);
