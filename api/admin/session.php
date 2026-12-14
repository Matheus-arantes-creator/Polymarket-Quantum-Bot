<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true, 'admin');

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    tradyn_fail(405, 'metodo');
}
if (empty($_SESSION['admin'])) {
    tradyn_ok(['admin' => false]);
}
tradyn_ok(['admin' => true, 'csrf' => tradyn_csrf_issue('csrf_admin')]);
