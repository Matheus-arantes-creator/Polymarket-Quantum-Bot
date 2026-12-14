<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

tradyn_boot(true, 'admin');
if (empty($_SESSION['admin'])) {
    tradyn_fail(401, 'login');
}
$pdo = tradyn_pdo();
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
    $status = trim((string) ($_GET['status'] ?? ''));
    $sql = 'SELECT id, email, language, origin, consent, status, created_at FROM subscribers';
    $args = [];
    if (in_array($status, ['pendente', 'ativo', 'descadastrado'], true)) {
        $sql .= ' WHERE status = ?';
        $args[] = $status;
    }
    $sql .= ' ORDER BY id DESC LIMIT 500';
    $st = $pdo->prepare($sql);
    $st->execute($args);
    $total = (int) $pdo->query('SELECT COUNT(*) FROM subscribers')->fetchColumn();
    tradyn_ok([
        'total' => $total,
        'subscribers' => $st->fetchAll(),
        'csrf' => tradyn_csrf_issue('csrf_admin'),
    ]);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
tradyn_csrf_check('csrf_admin');
$body = tradyn_body();
if (trim((string) ($body['action'] ?? '')) === 'csv') {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="lista.csv"');
    echo "email,language,origin,consent,status\n";
    foreach ($pdo->query('SELECT email, language, origin, consent, status FROM subscribers ORDER BY id') as $row) {
        echo $row['email'] . ',' . $row['language'] . ',' . $row['origin'] . ',' . $row['consent'] . ',' . $row['status'] . "\n";
    }
    exit;
}
$subject = trim((string) ($body['subject'] ?? ''));
$text = trim((string) ($body['body'] ?? ''));
$lang = trim((string) ($body['language'] ?? 'pt'));
if ($subject === '' || $text === '' || !in_array($lang, ['pt', 'es', 'en'], true)) {
    tradyn_fail(422, 'invalido');
}
$now = new DateTimeImmutable('now', new DateTimeZone('UTC'));
$ins = $pdo->prepare('INSERT INTO email_campaigns (subject, body, language, button_label, button_url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
$ins->execute([
    substr($subject, 0, 190),
    $text,
    $lang,
    substr(trim((string) ($body['button_label'] ?? '')), 0, 80),
    substr(trim((string) ($body['button_url'] ?? '')), 0, 255),
    'rascunho',
    tradyn_pay_now($now),
]);
$id = (int) $pdo->lastInsertId();
if (!empty($body['test_only'])) {
    tradyn_campaign_test($pdo, $id, $now);
} else {
    tradyn_campaign_queue($pdo, $id, $now);
}
tradyn_mail_drain($pdo, $now, tradyn_mailer_from_config(), 20);
tradyn_ok(['id' => $id]);
