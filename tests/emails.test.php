<?php
declare(strict_types=1);

require __DIR__ . '/pay-harness.php';

if (!defined('LICENSE_SECRET')) {
    define('LICENSE_SECRET', 'teste-licenca');
}
if (!defined('MAIL_TO_ADMIN')) {
    define('MAIL_TO_ADMIN', 'matheus@test.local');
}
if (!defined('POLYGONSCAN_BASE')) {
    define('POLYGONSCAN_BASE', 'https://polygonscan.com');
}

$fail = 0;
function mail_check(bool $ok, string $name): void
{
    global $fail;
    echo ($ok ? 'ok' : 'FAIL') . ' ' . $name . "\n";
    if (!$ok) {
        $fail++;
    }
}

$templates = ['welcome', 'authorize_reminder', 'tips', 'upgrade_1d', 'expiry_3d', 'expiry_1d', 'expired', 'review', 'confirm_optin', 'admin_sale', 'admin_review', 'campaign'];
$langs = ['pt', 'es', 'en'];
$brandOk = true;
$profitOk = true;
foreach ($templates as $template) {
    foreach ($langs as $lang) {
        $rendered = tradyn_mail_render($template, $lang, [
            'plan' => '7d',
            'amount' => '19.00',
            'start' => '2026-06-01 12:00:00',
            'end' => '2026-06-08 12:00:00',
            'panel_url' => 'https://tradyn.odysseusia.com/cliente',
            'tx_url' => 'https://polygonscan.com/tx/0xabc',
            'confirm_url' => 'https://tradyn.odysseusia.com/api/email/confirm.php?token=abc',
            'unsubscribe_url' => 'https://tradyn.odysseusia.com/api/email/unsubscribe.php?e=a@test.local&t=abc',
            'subject' => 'Novidade',
            'body' => 'Texto da campanha',
            'button_label' => 'Abrir',
            'button_url' => 'https://tradyn.odysseusia.com',
        ]);
        $blob = $rendered['html'] . $rendered['text'] . $rendered['subject'];
        if (!str_contains($rendered['html'], '#050D15') || !str_contains($blob, tradyn_mail_risk($lang))) {
            $brandOk = false;
        }
        if (preg_match('/lucro|profit|ROI|retorno garantido|ganho garantido/i', $blob)) {
            $profitOk = false;
        }
    }
}
mail_check($brandOk, 'cada e-mail tem marca e aviso de risco');
mail_check($profitOk, 'nenhum e-mail promete lucro');
mail_check(str_contains(tradyn_mail_render('review', 'pt', [])['text'], 'Recebemos sua transação, ela está em análise e será resolvida em até 24h. Suporte por DM no X @matheus_no_x'), 'texto de analise');

$pdo = tradyn_test_pdo();
$t0 = new DateTimeImmutable('2026-06-01 12:00:00', new DateTimeZone('UTC'));
$buyer = tradyn_test_customer($pdo, 'cliente@test.local');
$plan = tradyn_test_plan($pdo, '7d');
$made = tradyn_create_order($pdo, $buyer, $plan, '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'pt', true, $t0);
tradyn_activate_order($pdo, $made['order'], '0x' . str_repeat('22', 32), $t0, 'teste');
$active = tradyn_order_by_id($pdo, (int) $made['order']['id']);
tradyn_mail_schedule($pdo, $t0);
$welcome = $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'welcome'")->fetchColumn();
mail_check((int) $welcome === 1, 'boas-vindas no ativar');

$t2 = $t0->modify('+2 hours');
tradyn_mail_schedule($pdo, $t2);
$reminders = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'authorize_reminder'")->fetchColumn();
$pdo->prepare('UPDATE customers SET panel_authorized_at = ? WHERE id = ?')->execute([tradyn_pay_now($t0), $buyer]);
$authBuyer = tradyn_test_customer($pdo, 'auth@test.local', tradyn_pay_now($t0));
$authOrder = tradyn_create_order($pdo, $authBuyer, $plan, '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', 'en', true, $t0);
tradyn_activate_order($pdo, $authOrder['order'], '0x' . str_repeat('33', 32), $t0, 'teste');
tradyn_mail_schedule($pdo, $t2);
$authReminders = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'authorize_reminder' AND to_email = 'auth@test.local'")->fetchColumn();
mail_check($reminders === 1 && $authReminders === 0, 'lembrete so sem autorizacao, 2h depois');

$tDay = $t0->modify('+1 day');
tradyn_mail_schedule($pdo, $tDay);
$tips = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'tips'")->fetchColumn();
tradyn_unsubscribe($pdo, 'cliente@test.local', tradyn_mail_token('cliente@test.local'));
$before = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'tips'")->fetchColumn();
tradyn_mail_schedule($pdo, $tDay->modify('+1 hour'));
$after = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'tips'")->fetchColumn();
mail_check($tips >= 1 && $after === $before, 'oferta no dia seguinte e descadastro bloqueia');

$one = tradyn_test_customer($pdo, 'umdia@test.local');
$short = tradyn_create_order($pdo, $one, tradyn_test_plan($pdo, '1d'), '0xcccccccccccccccccccccccccccccccccccccccc', 'es', true, $t0);
tradyn_activate_order($pdo, $short['order'], '0x' . str_repeat('44', 32), $t0, 'teste');
$shortRow = tradyn_order_by_id($pdo, (int) $short['order']['id']);
$six = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', tradyn_at((string) $shortRow['ends_at'], '-6 hours'), new DateTimeZone('UTC'));
tradyn_mail_schedule($pdo, $six);
$upgrade = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'upgrade_1d' AND to_email = 'umdia@test.local'")->fetchColumn();
$end3 = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', tradyn_at((string) $active['ends_at'], '-3 days'), new DateTimeZone('UTC'));
tradyn_mail_schedule($pdo, $end3);
$d3 = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'expiry_3d' AND to_email = 'cliente@test.local'")->fetchColumn();
$end1 = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', tradyn_at((string) $active['ends_at'], '-1 day'), new DateTimeZone('UTC'));
tradyn_mail_schedule($pdo, $end1);
$d1 = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'expiry_1d' AND to_email = 'cliente@test.local'")->fetchColumn();
$ended = DateTimeImmutable::createFromFormat('Y-m-d H:i:s', (string) $active['ends_at'], new DateTimeZone('UTC'));
tradyn_mail_schedule($pdo, $ended);
$gone = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'expired' AND to_email = 'cliente@test.local'")->fetchColumn();
tradyn_mail_schedule($pdo, $ended);
$goneAgain = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE template = 'expired' AND to_email = 'cliente@test.local'")->fetchColumn();
mail_check($upgrade === 1 && $d3 === 1 && $d1 === 1 && $gone === 1 && $goneAgain === 1, 'relogio: upgrade, 3 dias, 1 dia, fim, sem duplicar');

$form = tradyn_subscribe_form($pdo, 'visitante@test.local', 'pt', '127.0.0.1', $t0);
$pending = $pdo->query("SELECT status, consent FROM subscribers WHERE email = 'visitante@test.local'")->fetch();
$token = (string) $pdo->query("SELECT confirm_token FROM subscribers WHERE email = 'visitante@test.local'")->fetchColumn();
$confirmed = tradyn_confirm_optin($pdo, $token, $t0);
$activeSub = $pdo->query("SELECT status, consent FROM subscribers WHERE email = 'visitante@test.local'")->fetch();
mail_check($form === 'pendente' && (string) $pending['status'] === 'pendente' && (int) $pending['consent'] === 0 && $confirmed && (string) $activeSub['status'] === 'ativo', 'double opt-in');

$mailer = new TradynArrayMailer();
$mailer->failTimes = 1;
$sentFirst = tradyn_mail_drain($pdo, $ended, $mailer, 50);
$retryRow = $pdo->query("SELECT attempts, status FROM email_queue WHERE status = 'pendente' ORDER BY id ASC LIMIT 1")->fetch();
$sentSecond = tradyn_mail_drain($pdo, $ended, $mailer, 50);
mail_check($sentFirst >= 0 && is_array($retryRow) && (int) $retryRow['attempts'] >= 1 && $sentSecond >= 1 && count($mailer->sent) >= 1, 'fila tenta de novo depois da falha');

$camp = $pdo->prepare('INSERT INTO email_campaigns (subject, body, language, button_label, button_url, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
$camp->execute(['Ola', 'Um aviso', 'pt', 'Ver', 'https://tradyn.odysseusia.com', 'rascunho', tradyn_pay_now($t0)]);
$id = (int) $pdo->lastInsertId();
tradyn_campaign_test($pdo, $id, $t0);
$testOnly = (int) $pdo->query("SELECT COUNT(*) FROM email_queue WHERE dedupe_key = 'campaign-test:$id'")->fetchColumn();
$queued = tradyn_campaign_queue($pdo, $id, $t0);
$queuedAgain = tradyn_campaign_queue($pdo, $id, $t0);
mail_check($testOnly === 1 && $queued >= 1 && $queuedAgain === 0, 'campanha de teste antes da lista, sem segundo envio');

echo "falhas=$fail\n";
exit($fail === 0 ? 0 : 1);
