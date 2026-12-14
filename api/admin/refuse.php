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

$body = tradyn_body();
$id = (int) ($body['id'] ?? 0);
$note = trim((string) ($body['note'] ?? ''));
if ($id < 1 || $note === '' || strlen($note) > 255) {
    tradyn_fail(422, 'invalido');
}

$pdo = tradyn_pdo();
$st = $pdo->prepare('UPDATE registrations SET status = "recusado", admin_note = ? WHERE id = ? AND status = "pendente"');
$st->execute([$note, $id]);
if ($st->rowCount() !== 1) {
    tradyn_fail(409, 'estado');
}
tradyn_log($pdo, 'recusar', $id, $note);
tradyn_ok(['id' => $id]);
