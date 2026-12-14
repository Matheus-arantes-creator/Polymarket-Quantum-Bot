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
$st = $pdo->prepare('SELECT status, expires_at FROM registrations WHERE customer_id = ? AND status = "ativo" ORDER BY id DESC');
$st->execute([(int) $_SESSION['client_id']]);
$active = false;
foreach ($st->fetchAll() as $row) {
    if (tradyn_status($row) === 'ativo') {
        $active = true;
        break;
    }
}
if (!$active) {
    tradyn_fail(403, 'inativo');
}
if (!defined('PACKAGE_ZIP') || !is_string(PACKAGE_ZIP) || PACKAGE_ZIP === '' || !is_file(PACKAGE_ZIP)) {
    tradyn_fail(404, 'pacote_indisponivel');
}

header('Content-Type: application/zip');
header('Content-Disposition: attachment; filename="tradyn-pro.zip"');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
readfile(PACKAGE_ZIP);
exit;
