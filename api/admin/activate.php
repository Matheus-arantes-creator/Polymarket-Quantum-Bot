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
if ($id < 1) {
    tradyn_fail(422, 'invalido');
}

$pdo = tradyn_pdo();
$pdo->beginTransaction();
$st = $pdo->prepare(
    'SELECT r.id, r.plan_id, r.from_wallet, r.is_founder, r.status, p.days, c.embedded_wallet'
    . ' FROM registrations r'
    . ' JOIN plans p ON p.id = r.plan_id'
    . ' JOIN customers c ON c.id = r.customer_id'
    . ' WHERE r.id = ? FOR UPDATE'
);
$st->execute([$id]);
$row = $st->fetch();
if (!$row || $row['status'] !== 'pendente') {
    $pdo->rollBack();
    tradyn_fail(409, 'estado');
}
$days = (int) $row['days'];
if ($days < 1) {
    $pdo->rollBack();
    tradyn_fail(422, 'plano');
}

$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$expires = $now->modify('+' . $days . ' days');
$iso = $expires->format('Y-m-d\TH:i:s\Z');
// Prefer embedded_wallet for the license payload when it is a valid 0x address.
$licenseWallet = (string) ($row['embedded_wallet'] ?? '');
if (!preg_match('/^0x[a-f0-9]{40}$/', $licenseWallet)) {
    $licenseWallet = (string) $row['from_wallet'];
}
$key = tradyn_license($licenseWallet, (string) $row['plan_id'], $iso);
$upd = $pdo->prepare('UPDATE registrations SET status = "ativo", starts_at = ?, expires_at = ?, license_key = ? WHERE id = ? AND status = "pendente"');
$upd->execute([
    $now->format('Y-m-d H:i:s'),
    $expires->format('Y-m-d H:i:s'),
    $key,
    $id,
]);

if ((int) $row['is_founder'] === 1) {
    $lock = $pdo->query('SELECT v FROM settings WHERE k = "founder_slots_left" FOR UPDATE')->fetch();
    $left = (int) ($lock['v'] ?? 0);
    if ($left > 0) {
        $left -= 1;
        $set = $pdo->prepare('UPDATE settings SET v = ? WHERE k = "founder_slots_left"');
        $set->execute([(string) $left]);
    }
    if ($left <= 0) {
        $pdo->exec('UPDATE settings SET v = "0" WHERE k = "founder_active"');
    }
}

tradyn_log($pdo, 'ativar', $id, (string) $row['plan_id']);
$pdo->commit();
tradyn_ok(['id' => $id, 'expires_at' => $iso]);
