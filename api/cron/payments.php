<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

$cli = PHP_SAPI === 'cli';
if (!$cli) {
    tradyn_boot(false);
    $secret = defined('CRON_SECRET') ? (string) CRON_SECRET : '';
    $sent = (string) ($_SERVER['HTTP_X_TRADYN_CRON'] ?? '');
    if ($secret === '' || !hash_equals($secret, $sent)) {
        tradyn_fail(401, 'cron');
    }
} else {
    $path = tradyn_config_path();
    if (is_file($path)) {
        require_once $path;
    }
}

$pdo = tradyn_pdo();
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$cfg = tradyn_pay_cfg(null);
$rpc = new TradynFailoverRpc(
    new TradynHttpRpc((string) (defined('POLYGON_RPC_PRIMARY') ? POLYGON_RPC_PRIMARY : 'https://polygon-rpc.com')),
    new TradynHttpRpc((string) (defined('POLYGON_RPC_BACKUP') ? POLYGON_RPC_BACKUP : 'https://polygon-bor-rpc.publicnode.com'))
);
$fromBlock = tradyn_pay_get($pdo, 'payment_scan_block');
$head = 0;
try {
    $head = tradyn_head_block($rpc);
} catch (Throwable) {
    $head = 0;
}
$start = $fromBlock !== '' ? max(0, (int) $fromBlock) : max(0, $head - 200);
$logs = [];
if ($head > 0 && preg_match('/^0x[a-fA-F0-9]{40}$/', $cfg['receiver'])) {
    try {
        $raw = $rpc->call('eth_getLogs', [[
            'fromBlock' => '0x' . dechex($start),
            'toBlock' => '0x' . dechex($head),
            'address' => $cfg['usdc'],
            'topics' => [TRADYN_TRANSFER_TOPIC, null, tradyn_pad_addr($cfg['receiver'])],
        ]]);
        if (is_array($raw)) {
            foreach ($raw as $log) {
                if (!is_array($log)) {
                    continue;
                }
                $blockHex = (string) ($log['blockNumber'] ?? '0x0');
                $block = $rpc->call('eth_getBlockByNumber', [$blockHex, false]);
                if (is_array($block) && isset($block['timestamp'])) {
                    $log['blockTimestamp'] = tradyn_hex_int((string) $block['timestamp']);
                }
                $logs[] = $log;
            }
        }
        tradyn_pay_set($pdo, 'payment_scan_block', (string) $head);
    } catch (Throwable) {
        $logs = [];
    }
}
$n = tradyn_cron_match($pdo, $logs, $rpc, $cfg, $now);
if ($cli) {
    echo "ativados=$n\n";
    exit(0);
}
tradyn_ok(['ativados' => $n]);
