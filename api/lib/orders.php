<?php
declare(strict_types=1);

require_once __DIR__ . '/chain.php';
require_once __DIR__ . '/rpc.php';

function tradyn_pay_now(DateTimeImmutable $now): string
{
    return $now->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
}

function tradyn_pay_unix(string $sqlTime): int
{
    $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $sqlTime, new DateTimeZone('UTC'));
    return $dt === false ? 0 : $dt->getTimestamp();
}

function tradyn_pay_get(PDO $pdo, string $key): string
{
    $st = $pdo->prepare('SELECT v FROM settings WHERE k = ?');
    $st->execute([$key]);
    $value = $st->fetchColumn();
    return is_string($value) ? $value : '';
}

function tradyn_pay_set(PDO $pdo, string $key, string $value): void
{
    $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $st = $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON DUPLICATE KEY UPDATE v = VALUES(v)');
        $st->execute([$key, $value]);
        return;
    }
    $st = $pdo->prepare('INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
    $st->execute([$key, $value]);
}

function tradyn_pay_log(PDO $pdo, ?int $orderId, ?string $hash, string $outcome, string $detail): void
{
    $st = $pdo->prepare('INSERT INTO payments_log (order_id, tx_hash, outcome, detail, created_at) VALUES (?, ?, ?, ?, ?)');
    $st->execute([$orderId, $hash, $outcome, substr($detail, 0, 255), tradyn_pay_now(new DateTimeImmutable('now', new DateTimeZone('UTC')))]);
}

/**
 * @return array{receiver: string, usdc: string, usdc_e: string, min_conf: int}
 */
function tradyn_pay_cfg(?array $override = null): array
{
    $cfg = [
        'receiver' => defined('TRADYN_RECEIVER') ? (string) TRADYN_RECEIVER : tradyn_pay_get_optional_receiver(),
        'usdc' => defined('USDC_POLYGON') ? (string) USDC_POLYGON : '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
        'usdc_e' => defined('USDC_E_POLYGON') ? (string) USDC_E_POLYGON : '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174',
        'min_conf' => 30,
    ];
    if ($override !== null) {
        $cfg = array_merge($cfg, $override);
    }
    return $cfg;
}

function tradyn_pay_get_optional_receiver(): string
{
    return '';
}

function tradyn_pay_int_cast(PDO $pdo): string
{
    return (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql' ? 'SIGNED' : 'INTEGER';
}

/**
 * @param array<string, mixed> $plan
 * @return array{ok: bool, error?: string, order?: array<string, mixed>}
 */
function tradyn_create_order(PDO $pdo, int $customerId, array $plan, string $fromWallet, string $language, bool $offers, DateTimeImmutable $now): array
{
    if (!preg_match('/^0x[a-f0-9]{40}$/', $fromWallet)) {
        return ['ok' => false, 'error' => 'invalido'];
    }
    $language = in_array($language, ['pt', 'es', 'en'], true) ? $language : 'pt';
    $open = $pdo->prepare(
        "SELECT * FROM orders WHERE customer_id = ? AND plan_id = ? AND status IN ('pendente', 'confirmando') AND expires_at > ? ORDER BY id DESC LIMIT 1"
    );
    $open->execute([$customerId, $plan['id'], tradyn_pay_now($now)]);
    $existing = $open->fetch();
    if ($existing) {
        return ['ok' => true, 'order' => $existing];
    }

    $pdo->beginTransaction();
    try {
        if ((string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql') {
            $pdo->query(TRADYN_SLOT_LOCK_SQL);
        }
        $left = (int) tradyn_pay_get($pdo, 'founder_slots_left');
        $founderOn = tradyn_pay_get($pdo, 'founder_active') === '1' && $left > 0;
        $eligible = (int) ($plan['founder_eligible'] ?? 0) === 1 && $plan['price_founder'] !== null && $plan['price_founder'] !== '';
        $isFounder = $founderOn && $eligible;
        if ($isFounder) {
            $cast = tradyn_pay_int_cast($pdo);
            $upd = $pdo->prepare(
                "UPDATE settings SET v = CAST(v AS $cast) - 1 WHERE k = 'founder_slots_left' AND CAST(v AS $cast) > 0"
            );
            $upd->execute();
            if ($upd->rowCount() !== 1) {
                $isFounder = false;
            }
        }
        $price = $isFounder ? (string) $plan['price_founder'] : (string) $plan['price_full'];
        $price = number_format((float) $price, 2, '.', '');
        $publicId = bin2hex(random_bytes(16));
        $expires = $now->modify('+30 minutes');
        $ins = $pdo->prepare(
            'INSERT INTO orders (public_id, customer_id, plan_id, price_usdc, is_founder, slot_held, from_wallet, status, language, offers_opt_in, expires_at, created_at)'
            . ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stamp = tradyn_pay_now($now);
        $ins->execute([
            $publicId,
            $customerId,
            $plan['id'],
            $price,
            $isFounder ? 1 : 0,
            $isFounder ? 1 : 0,
            $fromWallet,
            'pendente',
            $language,
            $offers ? 1 : 0,
            tradyn_pay_now($expires),
            $stamp,
        ]);
        $id = (int) $pdo->lastInsertId();
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
    $row = tradyn_order_by_id($pdo, $id);
    return ['ok' => true, 'order' => $row ?: []];
}

/** @return array<string, mixed>|null */
function tradyn_order_by_id(PDO $pdo, int $id): ?array
{
    $st = $pdo->prepare('SELECT * FROM orders WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    return is_array($row) ? $row : null;
}

/** @return array<string, mixed>|null */
function tradyn_order_by_public(PDO $pdo, string $publicId): ?array
{
    $st = $pdo->prepare('SELECT * FROM orders WHERE public_id = ?');
    $st->execute([$publicId]);
    $row = $st->fetch();
    return is_array($row) ? $row : null;
}

function tradyn_release_slot(PDO $pdo, array $order): void
{
    if ((int) ($order['slot_held'] ?? 0) !== 1) {
        return;
    }
    $cast = tradyn_pay_int_cast($pdo);
    $pdo->prepare("UPDATE settings SET v = CAST(v AS $cast) + 1 WHERE k = 'founder_slots_left'")->execute();
    $pdo->prepare('UPDATE orders SET slot_held = 0 WHERE id = ?')->execute([(int) $order['id']]);
}

/**
 * @param array<string, mixed> $order
 * @param array{receiver: string, usdc: string, usdc_e: string, min_conf: int} $cfg
 * @return array{ok: bool, status: string, reason: string}
 */
function tradyn_apply_verdict(PDO $pdo, array $order, string $txHash, array $verdict, DateTimeImmutable $now): array
{
    $id = (int) $order['id'];
    $action = $verdict['action'];
    $reason = $verdict['reason'];
    if (($order['status'] ?? '') === 'ativo') {
        return ['ok' => true, 'status' => 'ativo', 'reason' => 'ja_ativo'];
    }
    if (in_array((string) ($order['status'] ?? ''), ['expirado', 'reembolso', 'recusado'], true) && $action === 'ativar') {
        $action = 'analise';
        $reason = 'expirado';
    }
    $used = $pdo->prepare('SELECT id FROM orders WHERE tx_hash = ? AND id <> ?');
    $used->execute([$txHash, $id]);
    if ($used->fetch()) {
        tradyn_pay_log($pdo, $id, $txHash, 'repetida', 'tx ja usada');
        return ['ok' => false, 'status' => (string) $order['status'], 'reason' => 'repetida'];
    }
    if ($action === 'ativar') {
        tradyn_activate_order($pdo, $order, $txHash, $now, 'cadeia');
        return ['ok' => true, 'status' => 'ativo', 'reason' => $reason];
    }
    if ($action === 'aguardar') {
        $pdo->prepare("UPDATE orders SET status = 'confirmando', tx_hash = ? WHERE id = ? AND status IN ('pendente', 'confirmando')")->execute([$txHash, $id]);
        tradyn_pay_log($pdo, $id, $txHash, 'aguardar', $reason);
        return ['ok' => true, 'status' => 'confirmando', 'reason' => $reason];
    }
    if ($action === 'analise') {
        $pdo->prepare("UPDATE orders SET status = 'analise', tx_hash = ? WHERE id = ? AND status <> 'ativo'")->execute([$txHash, $id]);
        if ($reason === 'expirado') {
            $fresh = tradyn_order_by_id($pdo, $id);
            if ($fresh) {
                tradyn_release_slot($pdo, $fresh);
            }
        }
        tradyn_pay_log($pdo, $id, $txHash, 'analise', $reason);
        if (function_exists('tradyn_mail_payment_review')) {
            $fresh = tradyn_order_by_id($pdo, $id);
            if ($fresh) {
                tradyn_mail_payment_review($pdo, $fresh, $now);
            }
        }
        return ['ok' => true, 'status' => 'analise', 'reason' => $reason];
    }
    tradyn_pay_log($pdo, $id, $txHash, 'ignorar', $reason);
    return ['ok' => true, 'status' => (string) $order['status'], 'reason' => $reason];
}

function tradyn_activate_order(PDO $pdo, array $order, ?string $txHash, DateTimeImmutable $now, string $how): void
{
    $id = (int) $order['id'];
    if (($order['status'] ?? '') === 'ativo') {
        return;
    }
    $planSt = $pdo->prepare('SELECT days FROM plans WHERE id = ?');
    $planSt->execute([$order['plan_id']]);
    $days = (int) $planSt->fetchColumn();
    if ($days < 1) {
        $days = 1;
    }
    $start = tradyn_pay_now($now);
    $end = tradyn_pay_now($now->modify('+' . $days . ' days'));
    $secret = defined('LICENSE_SECRET') ? (string) LICENSE_SECRET : 'teste';
    $license = 'TRDN-' . strtoupper(hash_hmac('sha256', strtolower((string) $order['from_wallet']) . '|' . $order['plan_id'] . '|' . $end, $secret));
    $pdo->prepare(
        "UPDATE orders SET status = 'ativo', tx_hash = COALESCE(?, tx_hash), starts_at = ?, ends_at = ?, license_key = ?, slot_held = 0 WHERE id = ? AND status <> 'ativo'"
    )->execute([$txHash, $start, $end, $license, $id]);
    $reg = $pdo->prepare('SELECT id FROM registrations WHERE tx_hash = ?');
    $hashForReg = $txHash ?: ('0x' . str_repeat('0', 64));
    $reg->execute([$hashForReg]);
    if (!$reg->fetch()) {
        $ins = $pdo->prepare(
            'INSERT INTO registrations (customer_id, plan_id, price_paid, is_founder, tx_hash, from_wallet, status, starts_at, expires_at, license_key, created_at)'
            . ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            (int) $order['customer_id'],
            $order['plan_id'],
            $order['price_usdc'],
            (int) $order['is_founder'],
            $hashForReg,
            $order['from_wallet'],
            'ativo',
            $start,
            $end,
            $license,
            $start,
        ]);
    }
    tradyn_pay_log($pdo, $id, $txHash, 'ativo', $how);
    if (function_exists('tradyn_mail_payment_active')) {
        $fresh = tradyn_order_by_id($pdo, $id);
        if ($fresh) {
            tradyn_mail_payment_active($pdo, $fresh, $now);
        }
    }
}

/**
 * @param array{receiver: string, usdc: string, usdc_e: string, min_conf: int} $cfg
 * @return array{ok: bool, status: string, reason: string}
 */
function tradyn_verify_hash(PDO $pdo, array $order, string $txHash, TradynRpc $rpc, array $cfg, DateTimeImmutable $now): array
{
    if (!preg_match('/^0x[a-f0-9]{64}$/', $txHash)) {
        return ['ok' => false, 'status' => (string) $order['status'], 'reason' => 'invalido'];
    }
    $dup = $pdo->prepare('SELECT id, status FROM orders WHERE tx_hash = ? AND id <> ?');
    $dup->execute([$txHash, (int) $order['id']]);
    if ($dup->fetch()) {
        tradyn_pay_log($pdo, (int) $order['id'], $txHash, 'repetida', 'tx ja usada');
        return ['ok' => false, 'status' => (string) $order['status'], 'reason' => 'repetida'];
    }
    try {
        $receipt = tradyn_load_receipt($rpc, $txHash);
        $head = tradyn_head_block($rpc);
        $finalized = tradyn_finalized_block($rpc);
    } catch (Throwable) {
        return ['ok' => true, 'status' => (string) $order['status'], 'reason' => 'rpc'];
    }
    $order['created_unix'] = tradyn_pay_unix((string) $order['created_at']);
    $order['expires_unix'] = tradyn_pay_unix((string) $order['expires_at']);
    $verdict = tradyn_judge_payment($receipt, $order, $head, $finalized, $cfg);
    return tradyn_apply_verdict($pdo, $order, $txHash, $verdict, $now);
}

function tradyn_expire_orders(PDO $pdo, DateTimeImmutable $now): int
{
    $st = $pdo->prepare("SELECT * FROM orders WHERE status IN ('pendente', 'confirmando') AND expires_at <= ?");
    $st->execute([tradyn_pay_now($now)]);
    $n = 0;
    foreach ($st->fetchAll() as $order) {
        $pdo->prepare("UPDATE orders SET status = 'expirado' WHERE id = ? AND status IN ('pendente', 'confirmando')")->execute([(int) $order['id']]);
        tradyn_release_slot($pdo, $order);
        tradyn_pay_log($pdo, (int) $order['id'], $order['tx_hash'] !== null ? (string) $order['tx_hash'] : null, 'expirado', 'janela de 30 min');
        $n++;
    }
    return $n;
}

/**
 * @param list<array<string, mixed>> $logs
 * @param array{receiver: string, usdc: string, usdc_e: string, min_conf: int} $cfg
 */
function tradyn_cron_match(PDO $pdo, array $logs, TradynRpc $rpc, array $cfg, DateTimeImmutable $now): int
{
    tradyn_expire_orders($pdo, $now);
    $activated = 0;
    $open = $pdo->query("SELECT * FROM orders WHERE status IN ('pendente', 'confirmando', 'analise')")->fetchAll();
    foreach ($logs as $log) {
        if (!is_array($log)) {
            continue;
        }
        $move = tradyn_parse_transfer($log);
        if ($move === null) {
            continue;
        }
        if ($move['token'] !== strtolower($cfg['usdc']) || $move['to'] !== strtolower($cfg['receiver'])) {
            continue;
        }
        $hash = strtolower((string) ($log['transactionHash'] ?? ''));
        if (!preg_match('/^0x[a-f0-9]{64}$/', $hash)) {
            continue;
        }
        $matches = [];
        foreach ($open as $order) {
            if (strtolower((string) $order['from_wallet']) !== $move['from']) {
                continue;
            }
            if (tradyn_dec_cmp($move['value'], tradyn_usdc_units((string) $order['price_usdc'])) !== 0) {
                continue;
            }
            $created = tradyn_pay_unix((string) $order['created_at']);
            $expires = tradyn_pay_unix((string) $order['expires_at']);
            $blockTime = (int) ($log['blockTimestamp'] ?? 0);
            if ($blockTime > 0 && ($blockTime < $created || $blockTime > $expires)) {
                continue;
            }
            $matches[] = $order;
        }
        if (count($matches) !== 1) {
            if (count($matches) > 1) {
                tradyn_pay_log($pdo, null, $hash, 'analise', 'ambiguo');
            }
            continue;
        }
        $result = tradyn_verify_hash($pdo, $matches[0], $hash, $rpc, $cfg, $now);
        if (($result['status'] ?? '') === 'ativo') {
            $activated++;
        }
    }
    if (function_exists('tradyn_mail_schedule')) {
        tradyn_mail_schedule($pdo, $now);
    }
    if (function_exists('tradyn_mail_drain')) {
        tradyn_mail_drain($pdo, $now, tradyn_mailer_from_config(), 20);
    }
    return $activated;
}

/** @return array{ok: bool, error?: string} */
function tradyn_admin_activate(PDO $pdo, int $orderId, ?string $planId, DateTimeImmutable $now, string $mode): array
{
    $order = tradyn_order_by_id($pdo, $orderId);
    if (!$order) {
        return ['ok' => false, 'error' => 'ausente'];
    }
    if ($planId !== null && $planId !== '') {
        $plan = $pdo->prepare('SELECT id FROM plans WHERE id = ? AND active = 1');
        $plan->execute([$planId]);
        if (!$plan->fetch()) {
            return ['ok' => false, 'error' => 'plano'];
        }
        $pdo->prepare('UPDATE orders SET plan_id = ? WHERE id = ?')->execute([$planId, $orderId]);
        $order['plan_id'] = $planId;
    }
    if ($mode === 'reembolso') {
        $pdo->prepare("UPDATE orders SET status = 'reembolso' WHERE id = ?")->execute([$orderId]);
        tradyn_release_slot($pdo, $order);
        tradyn_pay_log($pdo, $orderId, $order['tx_hash'] !== null ? (string) $order['tx_hash'] : null, 'reembolso', 'admin');
        return ['ok' => true];
    }
    tradyn_activate_order($pdo, $order, $order['tx_hash'] !== null ? (string) $order['tx_hash'] : null, $now, 'admin');
    return ['ok' => true];
}
