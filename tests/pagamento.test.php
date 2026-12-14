<?php
declare(strict_types=1);

require __DIR__ . '/pay-harness.php';

if (!defined('LICENSE_SECRET')) {
    define('LICENSE_SECRET', 'teste-licenca');
}
if (!defined('POLYGONSCAN_BASE')) {
    define('POLYGONSCAN_BASE', 'https://polygonscan.com');
}

$fail = 0;
$lines = [];
function pay_check(bool $ok, string $name): void
{
    global $fail, $lines;
    $lines[] = ($ok ? 'ok' : 'FAIL') . ' ' . $name;
    if (!$ok) {
        $fail++;
    }
}

$cfg = tradyn_test_cfg();
$usdc = $cfg['usdc'];
$usdce = $cfg['usdc_e'];
$to = $cfg['receiver'];
$from = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
$created = 1_780_000_000;
$order = [
    'price_usdc' => '19.00',
    'from_wallet' => $from,
    'created_unix' => $created,
    'expires_unix' => $created + 1800,
];
$units = (int) tradyn_usdc_units('19.00');
$goodLog = tradyn_test_log($usdc, $from, $to, $units);

$okPay = tradyn_judge_payment(tradyn_test_receipt('0x1', 100, $created + 30, [$goodLog]), $order, 200, 200, $cfg);
pay_check($okPay['action'] === 'ativar', 'pagamento certo');

$few = tradyn_judge_payment(tradyn_test_receipt('0x1', 100, $created + 30, [$goodLog]), $order, 110, 50, $cfg);
pay_check($few['action'] === 'aguardar' && $few['reason'] === 'confirmacoes', 'confirmacoes insuficientes');

$bad = tradyn_judge_payment(tradyn_test_receipt('0x0', 100, $created + 30, [$goodLog]), $order, 200, 200, $cfg);
pay_check($bad['action'] === 'ignorar' && $bad['reason'] === 'tx_falhou', 'transacao falha');

$fake = tradyn_judge_payment(
    tradyn_test_receipt('0x1', 100, $created + 30, [tradyn_test_log('0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', $from, $to, $units)]),
    $order,
    200,
    200,
    $cfg
);
pay_check($fake['action'] === 'analise' && $fake['reason'] === 'token', 'token falso');

$dest = tradyn_judge_payment(
    tradyn_test_receipt('0x1', 100, $created + 30, [tradyn_test_log($usdc, $from, '0xcccccccccccccccccccccccccccccccccccccccc', $units)]),
    $order,
    200,
    200,
    $cfg
);
pay_check($dest['action'] === 'analise' && $dest['reason'] === 'destino', 'destino errado');

$small = tradyn_judge_payment(
    tradyn_test_receipt('0x1', 100, $created + 30, [tradyn_test_log($usdc, $from, $to, $units - 1)]),
    $order,
    200,
    200,
    $cfg
);
pay_check($small['action'] === 'analise' && $small['reason'] === 'valor_menor', 'valor a menos');

$large = tradyn_judge_payment(
    tradyn_test_receipt('0x1', 100, $created + 30, [tradyn_test_log($usdc, $from, $to, $units + 1)]),
    $order,
    200,
    200,
    $cfg
);
pay_check($large['action'] === 'analise' && $large['reason'] === 'valor_maior', 'valor a mais');

$bridged = tradyn_judge_payment(
    tradyn_test_receipt('0x1', 100, $created + 30, [tradyn_test_log($usdce, $from, $to, $units)]),
    $order,
    200,
    200,
    $cfg
);
pay_check($bridged['action'] === 'analise' && $bridged['reason'] === 'usdc_e', 'usdc.e em analise');

pay_check(str_contains(TRADYN_SLOT_LOCK_SQL, 'FOR UPDATE'), 'sql da vaga com FOR UPDATE');

$pdo = tradyn_test_pdo();
$now = new DateTimeImmutable('@' . $created);
$now = $now->setTimezone(new DateTimeZone('UTC'));
$a = tradyn_test_customer($pdo, 'a@test.local');
$b = tradyn_test_customer($pdo, 'b@test.local');
$plan = tradyn_test_plan($pdo, '7d');
$first = tradyn_create_order($pdo, $a, $plan, $from, 'pt', false, $now);
$secondFrom = '0xdddddddddddddddddddddddddddddddddddddddd';
$second = tradyn_create_order($pdo, $b, $plan, $secondFrom, 'es', false, $now);
pay_check(
    ($first['order']['is_founder'] ?? 0) == 1
    && ($first['order']['price_usdc'] ?? '') === '19.00'
    && ($second['order']['is_founder'] ?? 0) == 0
    && ($second['order']['price_usdc'] ?? '') === '39.00'
    && tradyn_pay_get($pdo, 'founder_slots_left') === '0',
    'duas pessoas na ultima vaga'
);

$hash = '0x' . str_repeat('ab', 32);
$receipt = tradyn_test_receipt('0x1', 100, $created + 40, [$goodLog]);
$rpc = tradyn_test_rpc($receipt, 200, 200);
$primary = new TradynScriptRpc([], true);
$failover = new TradynFailoverRpc($primary, $rpc);
$paid = tradyn_verify_hash($pdo, $first['order'], $hash, $failover, $cfg, $now);
pay_check(($paid['status'] ?? '') === 'ativo', 'rpc primario caido usa o reserva');

$again = tradyn_verify_hash($pdo, $second['order'], $hash, $rpc, $cfg, $now);
pay_check(($again['reason'] ?? '') === 'repetida' && ($again['status'] ?? '') !== 'ativo', 'tx repetida');

$late = tradyn_test_customer($pdo, 'late@test.local');
tradyn_pay_set($pdo, 'founder_slots_left', '5');
$lateOrder = tradyn_create_order($pdo, $late, $plan, $from, 'en', false, $now);
$pdo->prepare("UPDATE orders SET expires_at = ? WHERE id = ?")->execute(['2020-01-01 00:00:00', (int) $lateOrder['order']['id']]);
$lateOrder['order']['expires_at'] = '2020-01-01 00:00:00';
$lateHash = '0x' . str_repeat('cd', 32);
$lateReceipt = tradyn_test_receipt('0x1', 100, $created + 40, [tradyn_test_log($usdc, $from, $to, (int) tradyn_usdc_units('19.00'))]);
$lateRpc = tradyn_test_rpc($lateReceipt, 200, 200);
$lateResult = tradyn_verify_hash($pdo, $lateOrder['order'], $lateHash, $lateRpc, $cfg, $now);
pay_check(($lateResult['status'] ?? '') === 'analise' && ($lateResult['reason'] ?? '') === 'expirado', 'pedido expirado');

$quiet = tradyn_test_customer($pdo, 'quiet@test.local');
$quietFrom = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
$quietOrder = tradyn_create_order($pdo, $quiet, tradyn_test_plan($pdo, '1d'), $quietFrom, 'pt', false, $now);
$quietUnits = (int) tradyn_usdc_units((string) $quietOrder['order']['price_usdc']);
$quietHash = '0x' . str_repeat('11', 32);
$quietLog = tradyn_test_log($usdc, $quietFrom, $to, $quietUnits, $quietHash, $created + 50);
$quietReceipt = tradyn_test_receipt('0x1', 120, $created + 50, [$quietLog]);
$activated = tradyn_cron_match($pdo, [$quietLog], tradyn_test_rpc($quietReceipt, 200, 200), $cfg, $now);
$after = tradyn_order_by_id($pdo, (int) $quietOrder['order']['id']);
pay_check($activated === 1 && ($after['status'] ?? '') === 'ativo', 'cron ativa com a pagina fechada');

echo implode("\n", $lines) . "\n";
echo "falhas=$fail\n";
exit($fail === 0 ? 0 : 1);
