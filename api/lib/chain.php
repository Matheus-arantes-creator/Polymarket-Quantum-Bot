<?php
declare(strict_types=1);

/** Topico ERC-20 Transfer(address,address,uint256). */
const TRADYN_TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa' . '952ba7f163c4a11628f55a4df523b3ef';

/** Trava a linha das vagas no MySQL. O teste confere este texto. */
const TRADYN_SLOT_LOCK_SQL = "SELECT k, v FROM settings WHERE k IN ('founder_slots_left', 'founder_active') FOR UPDATE";

function tradyn_dec_mul_add(string $dec, int $mul, int $add): string
{
    $carry = $add;
    $out = '';
    for ($i = strlen($dec) - 1; $i >= 0; $i--) {
        $n = ((int) $dec[$i]) * $mul + $carry;
        $out = (string) ($n % 10) . $out;
        $carry = intdiv($n, 10);
    }
    while ($carry > 0) {
        $out = (string) ($carry % 10) . $out;
        $carry = intdiv($carry, 10);
    }
    return ltrim($out, '0') ?: '0';
}

function tradyn_hex_to_dec(string $hex): string
{
    $hex = strtolower($hex);
    if (str_starts_with($hex, '0x')) {
        $hex = substr($hex, 2);
    }
    $hex = ltrim($hex, '0');
    if ($hex === '') {
        return '0';
    }
    $map = '0123456789abcdef';
    $dec = '0';
    foreach (str_split($hex) as $ch) {
        $n = strpos($map, $ch);
        if ($n === false) {
            return '0';
        }
        $dec = tradyn_dec_mul_add($dec, 16, $n);
    }
    return $dec;
}

function tradyn_dec_cmp(string $a, string $b): int
{
    $a = ltrim($a, '0') ?: '0';
    $b = ltrim($b, '0') ?: '0';
    if (strlen($a) !== strlen($b)) {
        return strlen($a) <=> strlen($b);
    }
    return $a <=> $b;
}

function tradyn_usdc_units(string $price): string
{
    if (!preg_match('/^(\d+)(?:\.(\d{1,2}))?$/', $price, $m)) {
        return '0';
    }
    $cents = ((int) $m[1]) * 100 + (int) str_pad($m[2] ?? '0', 2, '0');
    return (string) ($cents * 10000);
}

function tradyn_topic_addr(string $topic): string
{
    $hex = strtolower($topic);
    if (str_starts_with($hex, '0x')) {
        $hex = substr($hex, 2);
    }
    return '0x' . substr($hex, -40);
}

function tradyn_usdc_balance(TradynRpc $rpc, string $token, string $wallet): string
{
    $data = '0x70a08231' . str_pad(substr(strtolower($wallet), 2), 64, '0', STR_PAD_LEFT);
    $raw = $rpc->call('eth_call', [['to' => $token, 'data' => $data], 'latest']);
    return is_string($raw) ? tradyn_hex_to_dec($raw) : '0';
}

function tradyn_pad_addr(string $addr): string
{
    return '0x' . str_pad(substr(strtolower($addr), 2), 64, '0', STR_PAD_LEFT);
}

function tradyn_hex_int(string $hex): int
{
    $hex = strtolower($hex);
    if (str_starts_with($hex, '0x')) {
        $hex = substr($hex, 2);
    }
    if ($hex === '') {
        return 0;
    }
    return (int) hexdec($hex);
}

/**
 * @param array<string, mixed> $log
 * @return array{token: string, from: string, to: string, value: string}|null
 */
function tradyn_parse_transfer(array $log): ?array
{
    $topics = $log['topics'] ?? null;
    if (!is_array($topics) || count($topics) < 3) {
        return null;
    }
    if (strtolower((string) $topics[0]) !== TRADYN_TRANSFER_TOPIC) {
        return null;
    }
    $token = strtolower((string) ($log['address'] ?? ''));
    if (!preg_match('/^0x[a-f0-9]{40}$/', $token)) {
        return null;
    }
    return [
        'token' => $token,
        'from' => tradyn_topic_addr((string) $topics[1]),
        'to' => tradyn_topic_addr((string) $topics[2]),
        'value' => tradyn_hex_to_dec((string) ($log['data'] ?? '0x0')),
    ];
}

/**
 * @param array<string, mixed> $receipt
 * @param array<string, mixed> $order
 * @param array{receiver: string, usdc: string, usdc_e: string, min_conf: int} $cfg
 * @return array{action: string, reason: string}
 */
function tradyn_judge_payment(array $receipt, array $order, int $headBlock, ?int $finalizedBlock, array $cfg): array
{
    if ($receipt === [] || !isset($receipt['status'])) {
        return ['action' => 'aguardar', 'reason' => 'sem_recibo'];
    }
    $status = strtolower((string) $receipt['status']);
    if ($status !== '0x1' && $status !== '1') {
        return ['action' => 'ignorar', 'reason' => 'tx_falhou'];
    }

    $block = tradyn_hex_int((string) ($receipt['blockNumber'] ?? '0x0'));
    $blockTime = (int) ($receipt['blockTimestamp'] ?? 0);
    $created = (int) ($order['created_unix'] ?? 0);
    $expires = (int) ($order['expires_unix'] ?? 0);
    if ($blockTime > 0 && $created > 0 && $blockTime < $created) {
        return ['action' => 'analise', 'reason' => 'antes_do_pedido'];
    }
    if ($blockTime > 0 && $expires > 0 && $blockTime > $expires) {
        return ['action' => 'analise', 'reason' => 'expirado'];
    }

    $confirmed = ($finalizedBlock !== null && $finalizedBlock >= $block)
        || ($headBlock - $block >= (int) $cfg['min_conf']);
    if (!$confirmed) {
        return ['action' => 'aguardar', 'reason' => 'confirmacoes'];
    }

    $want = tradyn_usdc_units((string) ($order['price_usdc'] ?? '0'));
    $from = strtolower((string) ($order['from_wallet'] ?? ''));
    $to = strtolower($cfg['receiver']);
    $usdc = strtolower($cfg['usdc']);
    $usdce = strtolower($cfg['usdc_e']);
    $logs = is_array($receipt['logs'] ?? null) ? $receipt['logs'] : [];

    $sawFake = false;
    $sawUsdce = false;
    $sawSmall = false;
    $sawLarge = false;
    $sawDest = false;
    $sawFrom = false;
    foreach ($logs as $log) {
        if (!is_array($log)) {
            continue;
        }
        $move = tradyn_parse_transfer($log);
        if ($move === null) {
            continue;
        }
        $sameParty = $move['from'] === $from && $move['to'] === $to;
        $sameValue = tradyn_dec_cmp($move['value'], $want) === 0;
        if ($move['token'] === $usdc && $sameParty && $sameValue) {
            return ['action' => 'ativar', 'reason' => 'usdc'];
        }
        if ($move['token'] === $usdce && $sameParty && $sameValue) {
            $sawUsdce = true;
        } elseif ($move['token'] === $usdc && $sameParty && tradyn_dec_cmp($move['value'], $want) < 0) {
            $sawSmall = true;
        } elseif ($move['token'] === $usdc && $sameParty && tradyn_dec_cmp($move['value'], $want) > 0) {
            $sawLarge = true;
        } elseif ($move['token'] === $usdc && $move['from'] === $from && $sameValue && $move['to'] !== $to) {
            $sawDest = true;
        } elseif ($move['token'] === $usdc && $move['to'] === $to && $sameValue && $move['from'] !== $from) {
            $sawFrom = true;
        } elseif ($move['token'] !== $usdc && $move['token'] !== $usdce) {
            $sawFake = true;
        }
    }
    if ($sawSmall) {
        return ['action' => 'analise', 'reason' => 'valor_menor'];
    }
    if ($sawLarge) {
        return ['action' => 'analise', 'reason' => 'valor_maior'];
    }
    if ($sawDest) {
        return ['action' => 'analise', 'reason' => 'destino'];
    }
    if ($sawFrom) {
        return ['action' => 'analise', 'reason' => 'origem'];
    }
    if ($sawUsdce) {
        return ['action' => 'analise', 'reason' => 'usdc_e'];
    }
    if ($sawFake) {
        return ['action' => 'analise', 'reason' => 'token'];
    }
    return ['action' => 'analise', 'reason' => 'sem_transferencia'];
}
