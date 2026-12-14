<?php
declare(strict_types=1);

require_once __DIR__ . '/orders.php';
require_once __DIR__ . '/templates.php';

interface TradynMailer
{
    public function send(string $to, string $subject, string $html, string $text): void;
}

final class TradynArrayMailer implements TradynMailer
{
    /** @var list<array{to: string, subject: string, html: string, text: string}> */
    public array $sent = [];
    public int $failTimes = 0;

    public function send(string $to, string $subject, string $html, string $text): void
    {
        if ($this->failTimes > 0) {
            $this->failTimes--;
            throw new RuntimeException('smtp');
        }
        $this->sent[] = ['to' => $to, 'subject' => $subject, 'html' => $html, 'text' => $text];
    }
}

final class TradynPhpMailerSender implements TradynMailer
{
    public function send(string $to, string $subject, string $html, string $text): void
    {
        $host = defined('SMTP_HOST') ? (string) SMTP_HOST : '';
        $user = defined('SMTP_USER') ? (string) SMTP_USER : '';
        $pass = defined('SMTP_PASS') ? (string) SMTP_PASS : '';
        $from = defined('SMTP_FROM') ? (string) SMTP_FROM : '';
        if ($host === '' || $user === '' || $pass === '' || $from === '') {
            throw new RuntimeException('smtp vazio');
        }
        $base = dirname(__DIR__) . '/vendor/phpmailer/src';
        require_once $base . '/Exception.php';
        require_once $base . '/PHPMailer.php';
        require_once $base . '/SMTP.php';
        $mail = new PHPMailer\PHPMailer\PHPMailer(true);
        $mail->isSMTP();
        $mail->Host = $host;
        $mail->SMTPAuth = true;
        $mail->Username = $user;
        $mail->Password = $pass;
        $mail->SMTPSecure = PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS;
        $mail->Port = (int) (defined('SMTP_PORT') ? SMTP_PORT : 465);
        $mail->CharSet = 'UTF-8';
        $mail->setFrom($from, 'Odysseus Tradyn');
        $mail->addAddress($to);
        $mail->isHTML(true);
        $mail->Subject = $subject;
        $mail->Body = $html;
        $mail->AltBody = $text;
        $mail->send();
    }
}

function tradyn_mailer_from_config(): TradynMailer
{
    return new TradynPhpMailerSender();
}

function tradyn_mail_base(): string
{
    return 'https://tradyn.odysseusia.com';
}

function tradyn_mail_token(string $email): string
{
    $secret = defined('LICENSE_SECRET') ? (string) LICENSE_SECRET : 'teste';
    return hash_hmac('sha256', strtolower($email), $secret);
}

function tradyn_enqueue(PDO $pdo, string $key, string $to, string $lang, string $template, array $payload, string $kind, DateTimeImmutable $when): bool
{
    $st = $pdo->prepare(
        'INSERT INTO email_queue (dedupe_key, to_email, language, template, payload_json, kind, status, attempts, not_before, created_at)'
        . ' VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)'
    );
    try {
        $stamp = tradyn_pay_now($when);
        $st->execute([$key, strtolower($to), $lang, $template, json_encode($payload, JSON_UNESCAPED_UNICODE), $kind, 'pendente', $stamp, $stamp]);
        return true;
    } catch (PDOException $e) {
        if ((string) $e->getCode() === '23000') {
            return false;
        }
        throw $e;
    }
}

function tradyn_offers_ok(PDO $pdo, string $email): bool
{
    $st = $pdo->prepare('SELECT status, consent FROM subscribers WHERE email = ?');
    $st->execute([strtolower($email)]);
    $row = $st->fetch();
    return is_array($row) && (string) $row['status'] === 'ativo' && (int) $row['consent'] === 1;
}

function tradyn_customer_email(PDO $pdo, int $customerId): string
{
    $st = $pdo->prepare('SELECT email FROM customers WHERE id = ?');
    $st->execute([$customerId]);
    $email = $st->fetchColumn();
    return is_string($email) ? strtolower($email) : '';
}

/** @param array<string, mixed> $order */
function tradyn_mail_payload(PDO $pdo, array $order): array
{
    $email = tradyn_customer_email($pdo, (int) $order['customer_id']);
    $base = tradyn_mail_base();
    $hash = (string) ($order['tx_hash'] ?? '');
    $scan = defined('POLYGONSCAN_BASE') ? (string) POLYGONSCAN_BASE : 'https://polygonscan.com';
    return [
        'email' => $email,
        'lang' => (string) ($order['language'] ?? 'pt'),
        'plan' => (string) $order['plan_id'],
        'amount' => (string) $order['price_usdc'],
        'start' => (string) ($order['starts_at'] ?? ''),
        'end' => (string) ($order['ends_at'] ?? ''),
        'panel_url' => $base . '/cliente',
        'tx_url' => $hash !== '' ? $scan . '/tx/' . $hash : '',
        'unsubscribe_url' => $email !== '' ? $base . '/api/email/unsubscribe.php?e=' . rawurlencode($email) . '&t=' . tradyn_mail_token($email) : '',
    ];
}

function tradyn_mail_payment_active(PDO $pdo, array $order, DateTimeImmutable $now): void
{
    $p = tradyn_mail_payload($pdo, $order);
    $id = (int) $order['id'];
    if ($p['email'] !== '') {
        tradyn_enqueue($pdo, 'welcome:' . $id, $p['email'], $p['lang'], 'welcome', $p, 'servico', $now);
        if ((int) ($order['offers_opt_in'] ?? 0) === 1) {
            tradyn_subscribe_purchase($pdo, $p['email'], $p['lang'], $now);
        }
    }
    $admin = defined('MAIL_TO_ADMIN') ? (string) MAIL_TO_ADMIN : '';
    if ($admin !== '') {
        tradyn_enqueue($pdo, 'admin-sale:' . $id, $admin, 'pt', 'admin_sale', $p, 'servico', $now);
    }
}

function tradyn_mail_payment_review(PDO $pdo, array $order, DateTimeImmutable $now): void
{
    $p = tradyn_mail_payload($pdo, $order);
    $id = (int) $order['id'];
    if ($p['email'] !== '') {
        tradyn_enqueue($pdo, 'review:' . $id, $p['email'], $p['lang'], 'review', $p, 'servico', $now);
    }
    $admin = defined('MAIL_TO_ADMIN') ? (string) MAIL_TO_ADMIN : '';
    if ($admin !== '') {
        tradyn_enqueue($pdo, 'admin-review:' . $id, $admin, 'pt', 'admin_review', $p, 'servico', $now);
    }
}

function tradyn_subscribe_purchase(PDO $pdo, string $email, string $lang, DateTimeImmutable $now): void
{
    $email = strtolower($email);
    $stamp = tradyn_pay_now($now);
    $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
    if ($driver === 'mysql') {
        $sql = 'INSERT INTO subscribers (email, language, origin, consent, consent_at, status, created_at) VALUES (?, ?, ?, 1, ?, ?, ?)'
            . ' ON DUPLICATE KEY UPDATE language = VALUES(language), consent = 1, consent_at = VALUES(consent_at), status = \'ativo\'';
    } else {
        $sql = 'INSERT INTO subscribers (email, language, origin, consent, consent_at, status, created_at) VALUES (?, ?, ?, 1, ?, ?, ?)'
            . ' ON CONFLICT(email) DO UPDATE SET language = excluded.language, consent = 1, consent_at = excluded.consent_at, status = \'ativo\'';
    }
    $pdo->prepare($sql)->execute([$email, $lang, 'compra', $stamp, 'ativo', $stamp]);
}

function tradyn_subscribe_form(PDO $pdo, string $email, string $lang, string $ip, DateTimeImmutable $now): string
{
    $email = strtolower(trim($email));
    $token = bin2hex(random_bytes(16));
    $stamp = tradyn_pay_now($now);
    $existing = $pdo->prepare('SELECT id, status FROM subscribers WHERE email = ?');
    $existing->execute([$email]);
    $row = $existing->fetch();
    if ($row && (string) $row['status'] === 'ativo') {
        return 'ja_ativo';
    }
    if ($row) {
        $pdo->prepare('UPDATE subscribers SET language = ?, confirm_token = ?, status = ?, origin = ? WHERE email = ?')
            ->execute([$lang, $token, 'pendente', 'site', $email]);
    } else {
        $pdo->prepare('INSERT INTO subscribers (email, language, origin, consent, confirm_token, status, consent_ip, created_at) VALUES (?, ?, ?, 0, ?, ?, ?, ?)')
            ->execute([$email, $lang, 'site', $token, 'pendente', $ip, $stamp]);
    }
    $url = tradyn_mail_base() . '/api/email/confirm.php?token=' . $token;
    tradyn_enqueue($pdo, 'optin:' . $email, $email, $lang, 'confirm_optin', [
        'confirm_url' => $url,
        'panel_url' => tradyn_mail_base() . '/cliente',
        'unsubscribe_url' => '',
    ], 'servico', $now);
    return 'pendente';
}

function tradyn_confirm_optin(PDO $pdo, string $token, DateTimeImmutable $now): bool
{
    $st = $pdo->prepare('SELECT id, status FROM subscribers WHERE confirm_token = ?');
    $st->execute([$token]);
    $row = $st->fetch();
    if (!$row) {
        return false;
    }
    $pdo->prepare('UPDATE subscribers SET status = ?, consent = 1, consent_at = ?, confirm_token = NULL WHERE id = ?')
        ->execute(['ativo', tradyn_pay_now($now), (int) $row['id']]);
    return true;
}

function tradyn_unsubscribe(PDO $pdo, string $email, string $token): bool
{
    $email = strtolower($token === '' ? '' : $email);
    if ($email === '' || !hash_equals(tradyn_mail_token($email), $token)) {
        return false;
    }
    $st = $pdo->prepare('UPDATE subscribers SET status = ?, consent = 0 WHERE email = ?');
    $st->execute(['descadastrado', $email]);
    return $st->rowCount() > 0;
}

function tradyn_at(string $sqlTime, string $modify): string
{
    $dt = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $sqlTime, new DateTimeZone('UTC'));
    if ($dt === false) {
        return $sqlTime;
    }
    return tradyn_pay_now($dt->modify($modify));
}

function tradyn_mail_schedule(PDO $pdo, DateTimeImmutable $now): void
{
    $nowSql = tradyn_pay_now($now);
    $rows = $pdo->query("SELECT * FROM orders WHERE status = 'ativo' AND ends_at IS NOT NULL")->fetchAll();
    foreach ($rows as $order) {
        $p = tradyn_mail_payload($pdo, $order);
        $email = $p['email'];
        if ($email === '') {
            continue;
        }
        $id = (int) $order['id'];
        $lang = $p['lang'];
        $offers = tradyn_offers_ok($pdo, $email);
        tradyn_enqueue($pdo, 'welcome:' . $id, $email, $lang, 'welcome', $p, 'servico', $now);
        $cust = $pdo->prepare('SELECT panel_authorized_at FROM customers WHERE id = ?');
        $cust->execute([(int) $order['customer_id']]);
        $authorized = $cust->fetchColumn();
        $remindAt = tradyn_at((string) $order['starts_at'], '+2 hours');
        if (($authorized === false || $authorized === null || $authorized === '') && $remindAt <= $nowSql) {
            tradyn_enqueue($pdo, 'reminder:' . $id, $email, $lang, 'authorize_reminder', $p, 'servico', $now);
        }
        $tipsAt = tradyn_at((string) $order['starts_at'], '+1 day');
        if ($offers && $tipsAt <= $nowSql) {
            tradyn_enqueue($pdo, 'tips:' . $id, $email, $lang, 'tips', $p, 'oferta', $now);
        }
        $end = (string) $order['ends_at'];
        if ((string) $order['plan_id'] === '1d') {
            $up = tradyn_at($end, '-6 hours');
            if ($offers && $up <= $nowSql && $nowSql < $end) {
                tradyn_enqueue($pdo, 'upgrade:' . $id, $email, $lang, 'upgrade_1d', $p, 'oferta', $now);
            }
        } else {
            $d3 = tradyn_at($end, '-3 days');
            $d1 = tradyn_at($end, '-1 day');
            if ($d3 <= $nowSql && $nowSql < $end) {
                tradyn_enqueue($pdo, 'expiry3:' . $id, $email, $lang, 'expiry_3d', $p, 'servico', $now);
            }
            if ($d1 <= $nowSql && $nowSql < $end) {
                tradyn_enqueue($pdo, 'expiry1:' . $id, $email, $lang, 'expiry_1d', $p, 'servico', $now);
            }
        }
        if ($end <= $nowSql) {
            tradyn_enqueue($pdo, 'expired:' . $id, $email, $lang, 'expired', $p, 'servico', $now);
        }
    }
}

function tradyn_mail_drain(PDO $pdo, DateTimeImmutable $now, TradynMailer $mailer, int $batch): int
{
    $st = $pdo->prepare("SELECT * FROM email_queue WHERE status = 'pendente' AND not_before <= ? AND attempts < 5 ORDER BY id ASC LIMIT " . (int) $batch);
    $st->execute([tradyn_pay_now($now)]);
    $n = 0;
    foreach ($st->fetchAll() as $row) {
        if ((string) $row['kind'] === 'oferta' && !tradyn_offers_ok($pdo, (string) $row['to_email'])) {
            $pdo->prepare("UPDATE email_queue SET status = 'cancelado', last_error = 'sem_consentimento' WHERE id = ?")->execute([(int) $row['id']]);
            continue;
        }
        $payload = json_decode((string) $row['payload_json'], true);
        if (!is_array($payload)) {
            $payload = [];
        }
        $payload = array_map(static fn ($v) => is_scalar($v) ? (string) $v : '', $payload);
        $rendered = tradyn_mail_render((string) $row['template'], (string) $row['language'], $payload);
        try {
            $mailer->send((string) $row['to_email'], $rendered['subject'], $rendered['html'], $rendered['text']);
            $pdo->prepare("UPDATE email_queue SET status = 'enviado', sent_at = ?, last_error = NULL WHERE id = ?")
                ->execute([tradyn_pay_now($now), (int) $row['id']]);
            $n++;
        } catch (Throwable $e) {
            $attempts = (int) $row['attempts'] + 1;
            $status = $attempts >= 5 ? 'erro' : 'pendente';
            $pdo->prepare('UPDATE email_queue SET attempts = ?, status = ?, last_error = ? WHERE id = ?')
                ->execute([$attempts, $status, substr($e->getMessage(), 0, 255), (int) $row['id']]);
        }
    }
    return $n;
}

function tradyn_campaign_test(PDO $pdo, int $campaignId, DateTimeImmutable $now): bool
{
    $admin = defined('MAIL_TO_ADMIN') ? (string) MAIL_TO_ADMIN : '';
    if ($admin === '') {
        return false;
    }
    $st = $pdo->prepare('SELECT * FROM email_campaigns WHERE id = ?');
    $st->execute([$campaignId]);
    $row = $st->fetch();
    if (!$row) {
        return false;
    }
    tradyn_enqueue($pdo, 'campaign-test:' . $campaignId, $admin, (string) $row['language'], 'campaign', [
        'subject' => (string) $row['subject'],
        'body' => (string) $row['body'],
        'button_label' => (string) ($row['button_label'] ?? ''),
        'button_url' => (string) ($row['button_url'] ?? ''),
        'unsubscribe_url' => tradyn_mail_base() . '/api/email/unsubscribe.php?e=' . rawurlencode($admin) . '&t=' . tradyn_mail_token($admin),
    ], 'servico', $now);
    return true;
}

function tradyn_campaign_queue(PDO $pdo, int $campaignId, DateTimeImmutable $now): int
{
    $st = $pdo->prepare('SELECT * FROM email_campaigns WHERE id = ?');
    $st->execute([$campaignId]);
    $row = $st->fetch();
    if (!$row || (string) $row['status'] === 'enviada') {
        return 0;
    }
    $people = $pdo->query("SELECT email, language FROM subscribers WHERE status = 'ativo' AND consent = 1")->fetchAll();
    $n = 0;
    foreach ($people as $person) {
        $email = (string) $person['email'];
        $ok = tradyn_enqueue($pdo, 'campaign:' . $campaignId . ':' . $email, $email, (string) $row['language'], 'campaign', [
            'subject' => (string) $row['subject'],
            'body' => (string) $row['body'],
            'button_label' => (string) ($row['button_label'] ?? ''),
            'button_url' => (string) ($row['button_url'] ?? ''),
            'unsubscribe_url' => tradyn_mail_base() . '/api/email/unsubscribe.php?e=' . rawurlencode($email) . '&t=' . tradyn_mail_token($email),
        ], 'oferta', $now);
        if ($ok) {
            $n++;
        }
    }
    $pdo->prepare("UPDATE email_campaigns SET status = 'enviada' WHERE id = ?")->execute([$campaignId]);
    return $n;
}
