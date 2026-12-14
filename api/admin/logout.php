<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true, 'admin');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
if (empty($_SESSION['admin'])) {
    tradyn_fail(401, 'login');
}
tradyn_csrf_check('csrf_admin');
unset($_SESSION['admin'], $_SESSION['csrf_admin']);
tradyn_ok([]);
