<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/api/lib/mail.php';

function tradyn_test_pdo(): PDO
{
    $pdo = new PDO('sqlite::memory:');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->exec('CREATE TABLE plans (id TEXT PRIMARY KEY, days INTEGER, price_full TEXT, price_founder TEXT, founder_eligible INTEGER, active INTEGER)');
    $pdo->exec("INSERT INTO plans VALUES ('1d',1,'9.99',NULL,0,1),('7d',7,'39.00','19.00',1,1),('30d',30,'97.00','49.00',1,1),('90d',90,'149.00','99.00',1,1)");
    $pdo->exec('CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    $pdo->exec("INSERT INTO settings VALUES ('founder_slots_total','20'),('founder_slots_left','1'),('founder_active','1'),('receiving_wallet','0x2518d43eB0c035022A345Adbe6b2009291489E80')");
    $pdo->exec('CREATE TABLE customers (id INTEGER PRIMARY KEY, privy_user_id TEXT, email TEXT, language TEXT, offers_opt_in INTEGER DEFAULT 0, panel_authorized_at TEXT, consent_at TEXT, consent_ip TEXT)');
    $pdo->exec('CREATE TABLE registrations (id INTEGER PRIMARY KEY, customer_id INTEGER, plan_id TEXT, price_paid TEXT, is_founder INTEGER, tx_hash TEXT UNIQUE, from_wallet TEXT, status TEXT, starts_at TEXT, expires_at TEXT, license_key TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE orders (id INTEGER PRIMARY KEY, public_id TEXT UNIQUE, customer_id INTEGER, plan_id TEXT, price_usdc TEXT, is_founder INTEGER, slot_held INTEGER, from_wallet TEXT, tx_hash TEXT UNIQUE, status TEXT, language TEXT, offers_opt_in INTEGER, starts_at TEXT, ends_at TEXT, expires_at TEXT, license_key TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE payments_log (id INTEGER PRIMARY KEY, order_id INTEGER, tx_hash TEXT, outcome TEXT, detail TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE subscribers (id INTEGER PRIMARY KEY, email TEXT UNIQUE, language TEXT, origin TEXT, consent INTEGER, consent_at TEXT, consent_ip TEXT, confirm_token TEXT, status TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE email_queue (id INTEGER PRIMARY KEY, dedupe_key TEXT UNIQUE, to_email TEXT, language TEXT, template TEXT, payload_json TEXT, kind TEXT, status TEXT, attempts INTEGER, last_error TEXT, not_before TEXT, sent_at TEXT, created_at TEXT)');
    $pdo->exec('CREATE TABLE email_campaigns (id INTEGER PRIMARY KEY, subject TEXT, body TEXT, language TEXT, button_label TEXT, button_url TEXT, status TEXT, created_at TEXT)');
    return $pdo;
}

function tradyn_test_customer(PDO $pdo, string $email, ?string $authorized = null): int
{
    $st = $pdo->prepare('INSERT INTO customers (privy_user_id, email, language, panel_authorized_at) VALUES (?, ?, ?, ?)');
    $st->execute(['did:privy:' . $email, $email, 'pt', $authorized]);
    return (int) $pdo->lastInsertId();
}

function tradyn_test_plan(PDO $pdo, string $id): array
{
    $st = $pdo->prepare('SELECT * FROM plans WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!is_array($row)) {
        throw new RuntimeException('plano');
    }
    return $row;
}

function tradyn_test_units_hex(int $units): string
{
    return '0x' . str_pad(dechex($units), 64, '0', STR_PAD_LEFT);
}

/** @return array<string, mixed> */
function tradyn_test_log(string $token, string $from, string $to, int $units, ?string $hash = null, ?int $time = null): array
{
    $log = [
        'address' => $token,
        'topics' => [TRADYN_TRANSFER_TOPIC, tradyn_pad_addr($from), tradyn_pad_addr($to)],
        'data' => tradyn_test_units_hex($units),
    ];
    if ($hash !== null) {
        $log['transactionHash'] = $hash;
    }
    if ($time !== null) {
        $log['blockTimestamp'] = $time;
    }
    return $log;
}

/** @param list<array<string, mixed>> $logs */
function tradyn_test_receipt(string $status, int $block, int $time, array $logs): array
{
    return [
        'status' => $status,
        'blockNumber' => '0x' . dechex($block),
        'blockTimestamp' => $time,
        'logs' => $logs,
    ];
}

function tradyn_test_rpc(array $receipt, int $head, ?int $finalized): TradynRpc
{
    return new TradynScriptRpc([
        'eth_getTransactionReceipt' => $receipt,
        'eth_blockNumber' => '0x' . dechex($head),
        'eth_getBlockByNumber' => static function (array $params) use ($receipt, $finalized): ?array {
            if (($params[0] ?? '') === 'finalized') {
                return $finalized === null ? null : ['number' => '0x' . dechex($finalized)];
            }
            return ['timestamp' => '0x' . dechex((int) $receipt['blockTimestamp']), 'number' => $params[0] ?? '0x0'];
        },
    ]);
}

function tradyn_test_cfg(): array
{
    return [
        'receiver' => '0x2518d43eb0c035022a345adbe6b2009291489e80',
        'usdc' => '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359',
        'usdc_e' => '0x2791bca1f2de4661ed88a30c99a7a9449aa84174',
        'min_conf' => 30,
    ];
}
