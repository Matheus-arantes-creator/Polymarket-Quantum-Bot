<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true);
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
if (empty($_SESSION['client_id'])) {
    tradyn_fail(401, 'login');
}
tradyn_csrf_check('csrf_client');
$pdo = tradyn_pdo();
$stamp = (new DateTimeImmutable('now', new DateTimeZone('UTC')))->format('Y-m-d H:i:s');
$pdo->prepare('UPDATE customers SET panel_authorized_at = ? WHERE id = ?')->execute([$stamp, (int) $_SESSION['client_id']]);
tradyn_ok([]);
