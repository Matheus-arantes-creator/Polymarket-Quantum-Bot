<?php
declare(strict_types=1);
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(true);

if (empty($_SESSION['admin'])) {
    tradyn_fail(401, 'login');
}

$pdo = tradyn_pdo();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $plans = $pdo->query('SELECT id, days, price_full, price_founder, founder_eligible, badge, sort_order, active FROM plans ORDER BY sort_order ASC')->fetchAll();
    $settings = [];
    foreach ($pdo->query('SELECT k, v FROM settings')->fetchAll() as $row) {
        $settings[$row['k']] = $row['v'];
    }
    tradyn_ok([
        'plans' => $plans,
        'settings' => $settings,
        'csrf' => tradyn_csrf_issue('csrf_admin'),
    ]);
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
tradyn_csrf_check('csrf_admin');
$body = tradyn_body();

$wallet = trim((string) ($body['receiving_wallet'] ?? ''));
if ($wallet !== 'SUA_CARTEIRA' && !preg_match('/^0x[a-fA-F0-9]{40}$/', $wallet)) {
    tradyn_fail(422, 'invalido');
}
$total = (int) ($body['founder_slots_total'] ?? -1);
$left = (int) ($body['founder_slots_left'] ?? -1);
if ($total < 0 || $left < 0 || $left > $total || $total > 100000) {
    tradyn_fail(422, 'invalido');
}
$active = !empty($body['founder_active']) && $left > 0;

$plans = $body['plans'] ?? null;
if (!is_array($plans)) {
    tradyn_fail(422, 'invalido');
}

$pdo->beginTransaction();
$known = $pdo->query('SELECT id FROM plans')->fetchAll(PDO::FETCH_COLUMN);
$knownIds = array_map('strval', $known);
foreach ($plans as $plan) {
    if (!is_array($plan)) {
        $pdo->rollBack();
        tradyn_fail(422, 'invalido');
    }
    $id = (string) ($plan['id'] ?? '');
    if (!in_array($id, $knownIds, true)) {
        $pdo->rollBack();
        tradyn_fail(422, 'plano');
    }
    $full = $plan['price_full'] ?? null;
    if (!is_numeric($full) || (float) $full < 0 || (float) $full > 100000) {
        $pdo->rollBack();
        tradyn_fail(422, 'invalido');
    }
    $founder = $plan['price_founder'] ?? null;
    if ($founder !== null && $founder !== '' && (!is_numeric($founder) || (float) $founder < 0)) {
        $pdo->rollBack();
        tradyn_fail(422, 'invalido');
    }
    $founderSql = ($founder === null || $founder === '') ? null : number_format((float) $founder, 2, '.', '');
    $upd = $pdo->prepare('UPDATE plans SET price_full = ?, price_founder = ? WHERE id = ?');
    $upd->execute([number_format((float) $full, 2, '.', ''), $founderSql, $id]);
}

$set = $pdo->prepare('UPDATE settings SET v = ? WHERE k = ?');
$set->execute([(string) $total, 'founder_slots_total']);
$set->execute([(string) $left, 'founder_slots_left']);
$set->execute([$active ? '1' : '0', 'founder_active']);
$set->execute([$wallet, 'receiving_wallet']);
tradyn_log($pdo, 'precos', null, 'vagas=' . $left);
$pdo->commit();
tradyn_ok([]);
