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
unset($_SESSION['client_id'], $_SESSION['csrf_client']);
tradyn_ok([]);
