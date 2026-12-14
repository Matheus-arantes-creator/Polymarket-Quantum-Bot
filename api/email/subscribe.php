<?php
declare(strict_types=1);

require dirname(__DIR__) . '/_bootstrap.php';
require dirname(__DIR__) . '/lib/mail.php';

tradyn_boot(false);
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    tradyn_fail(405, 'metodo');
}
$pdo = tradyn_pdo();
if (!tradyn_rate_ok($pdo, 'subscribe', 5, 600)) {
    tradyn_fail(429, 'rate');
}
$body = tradyn_body();
if (trim((string) ($body['website'] ?? '')) !== '') {
    tradyn_ok(['status' => 'ok']);
}
$email = strtolower(trim((string) ($body['email'] ?? '')));
$lang = trim((string) ($body['language'] ?? 'pt'));
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    tradyn_fail(422, 'invalido');
}
if (!in_array($lang, ['pt', 'es', 'en'], true)) {
    $lang = 'pt';
}
$status = tradyn_subscribe_form($pdo, $email, $lang, tradyn_ip(), new DateTimeImmutable('now', new DateTimeZone('UTC')));
tradyn_mail_drain($pdo, new DateTimeImmutable('now', new DateTimeZone('UTC')), tradyn_mailer_from_config(), 5);
tradyn_ok(['status' => $status]);
