<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
tradyn_boot(false);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    tradyn_fail(405, 'metodo');
}

$pdo = tradyn_pdo();
$rows = $pdo->query('SELECT id, days, price_full, price_founder, founder_eligible, badge, sort_order FROM plans WHERE active = 1 ORDER BY sort_order ASC, id ASC')->fetchAll();
$plans = [];
foreach ($rows as $row) {
    $plans[] = [
        'id' => $row['id'],
        'days' => (int) $row['days'],
        'full' => (float) $row['price_full'],
        'founder' => $row['price_founder'] === null ? null : (float) $row['price_founder'],
        'founder_eligible' => (int) $row['founder_eligible'] === 1,
        'badge' => $row['badge'] !== null && $row['badge'] !== '' ? $row['badge'] : null,
        'sort_order' => (int) $row['sort_order'],
    ];
}
$wallet = '';
$fromDb = tradyn_setting($pdo, 'receiving_wallet');
if (preg_match('/^0x[a-fA-F0-9]{40}$/', $fromDb)) {
    $wallet = $fromDb;
} elseif (defined('TRADYN_RECEIVER') && is_string(TRADYN_RECEIVER) && preg_match('/^0x[a-fA-F0-9]{40}$/', TRADYN_RECEIVER)) {
    $wallet = TRADYN_RECEIVER;
}

tradyn_ok([
    'plans' => $plans,
    'founder_active' => tradyn_setting($pdo, 'founder_active') === '1',
    'founder_slots_total' => (int) tradyn_setting($pdo, 'founder_slots_total'),
    'founder_slots_left' => (int) tradyn_setting($pdo, 'founder_slots_left'),
    'receiving_wallet' => $wallet,
]);
