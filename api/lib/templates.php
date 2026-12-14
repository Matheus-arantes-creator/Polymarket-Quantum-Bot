<?php
declare(strict_types=1);

function tradyn_mail_risk(string $lang): string
{
    if ($lang === 'es') {
        return 'Los mercados de predicción tienen riesgo de pérdida. Esto no es recomendación de inversión. No hay promesa de resultado. Tú eres responsable de cumplir las leyes y los términos de Polymarket en tu país. Polymarket restringe algunas jurisdicciones.';
    }
    if ($lang === 'en') {
        return 'Prediction markets can lose money. This is not investment advice. There is no promise of a result. You are responsible for following the law and Polymarket\'s terms in your country. Polymarket restricts some jurisdictions.';
    }
    return 'Mercados de previsão têm risco de perda. Isto não é recomendação de investimento. Não há promessa de resultado. Você é responsável por cumprir as leis e os termos da Polymarket no seu país. A Polymarket restringe algumas jurisdições.';
}

/** @param array<string, string> $data */
function tradyn_mail_render(string $template, string $lang, array $data): array
{
    $lang = in_array($lang, ['pt', 'es', 'en'], true) ? $lang : 'pt';
    $copy = tradyn_mail_copy($template, $lang, $data);
    $html = tradyn_mail_html($copy['subject'], $copy['html'], $lang, $data);
    $text = $copy['text'] . "\n\n" . tradyn_mail_risk($lang);
    return ['subject' => $copy['subject'], 'html' => $html, 'text' => $text];
}

/** @param array<string, string> $data */
function tradyn_mail_html(string $subject, string $bodyHtml, string $lang, array $data): string
{
    $risk = htmlspecialchars(tradyn_mail_risk($lang), ENT_QUOTES, 'UTF-8');
    $unsub = '';
    if (!empty($data['unsubscribe_url'])) {
        $label = $lang === 'en' ? 'Unsubscribe' : ($lang === 'es' ? 'Cancelar suscripción' : 'Descadastrar');
        $unsub = '<p style="margin:16px 0 0"><a href="' . htmlspecialchars($data['unsubscribe_url'], ENT_QUOTES, 'UTF-8') . '" style="color:#35C9C0">' . $label . '</a></p>';
    }
    $title = htmlspecialchars($subject, ENT_QUOTES, 'UTF-8');
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600&family=Manrope:wght@400;600&display=swap" rel="stylesheet"></head>'
        . '<body style="margin:0;background:#050D15;color:#F4EBDD;font-family:Manrope,Arial,sans-serif">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#050D15"><tr><td align="center" style="padding:28px 16px">'
        . '<table role="presentation" width="100%" style="max-width:560px"><tr><td>'
        . '<p style="font-family:Cinzel,Georgia,serif;color:#C9A45C;font-size:22px;margin:0 0 8px">Odysseus Tradyn</p>'
        . '<img src="https://tradyn.odysseusia.com/brand/favicon-180.png" alt="Odysseus Tradyn" width="48" height="48" style="display:block;margin:0 0 18px">'
        . '<h1 style="font-family:Cinzel,Georgia,serif;color:#F4EBDD;font-size:26px;margin:0 0 16px">' . $title . '</h1>'
        . '<div style="font-size:16px;line-height:1.5">' . $bodyHtml . '</div>'
        . $unsub
        . '<p style="margin-top:28px;color:#C9A45C;font-size:13px;line-height:1.45">' . $risk . '</p>'
        . '</td></tr></table></td></tr></table></body></html>';
}

/** @param array<string, string> $d */
function tradyn_mail_copy(string $template, string $lang, array $d): array
{
    $plan = htmlspecialchars((string) ($d['plan'] ?? ''), ENT_QUOTES, 'UTF-8');
    $amount = htmlspecialchars((string) ($d['amount'] ?? ''), ENT_QUOTES, 'UTF-8');
    $start = htmlspecialchars((string) ($d['start'] ?? ''), ENT_QUOTES, 'UTF-8');
    $end = htmlspecialchars((string) ($d['end'] ?? ''), ENT_QUOTES, 'UTF-8');
    $panel = htmlspecialchars((string) ($d['panel_url'] ?? 'https://tradyn.odysseusia.com/cliente'), ENT_QUOTES, 'UTF-8');
    $scan = htmlspecialchars((string) ($d['tx_url'] ?? ''), ENT_QUOTES, 'UTF-8');
    $confirm = htmlspecialchars((string) ($d['confirm_url'] ?? ''), ENT_QUOTES, 'UTF-8');
    $btn = static function (string $href, string $label): string {
        return '<p style="margin:18px 0"><a href="' . $href . '" style="background:#35C9C0;color:#050D15;text-decoration:none;padding:12px 18px;border-radius:8px;display:inline-block;font-weight:600">'
            . htmlspecialchars($label, ENT_QUOTES, 'UTF-8') . '</a></p>';
    };
    $scanLine = $scan !== '' ? '<p><a href="' . $scan . '" style="color:#35C9C0">Polygonscan</a></p>' : '';
    $L = [
        'pt' => [
            'welcome' => ['Bem-vindo ao Odysseus Tradyn', 'Seu plano ' . $plan . ' está ativo. Valor pago: ' . $amount . ' USDC. Início: ' . $start . '. Fim: ' . $end . '.',
                'Autorize o Tradyn no painel, escolha os robôs, comece em paper e só passe ao real quando quiser. O servidor não saca da sua carteira. Você revoga quando quiser. Suporte por DM no X @matheus_no_x.'],
            'authorize_reminder' => ['Falta autorizar o Tradyn', 'Seu plano está ativo e a autorização ainda não aparece no painel.', 'Abra o painel e autorize. Sem isso os robôs não operam a sua carteira.'],
            'tips' => ['Limites do primeiro dia', 'Comece com a parada diária e o tamanho de ordem que você já entende.', 'Paper mostra o fluxo. Real só depois da autorização e com o limite que você aceita perder.'],
            'upgrade_1d' => ['Seu plano de 1 dia está acabando', 'Faltam cerca de 6 horas. Os planos de 7 e 30 dias estão no painel.', 'A renovação é uma compra nova. Não há renovação automática.'],
            'expiry_3d' => ['Seu plano acaba em 3 dias', 'O plano ' . $plan . ' termina em ' . $end . '.', 'Renove no painel se quiser continuar.'],
            'expiry_1d' => ['Seu plano acaba amanhã', 'O plano ' . $plan . ' termina em ' . $end . '.', 'Renove no painel se quiser continuar.'],
            'expired' => ['Seu plano terminou', 'Seu plano terminou e os robôs foram pausados.', 'O saldo continua na sua carteira. Renove no painel se quiser voltar.'],
            'review' => ['Pagamento em análise', 'Recebemos sua transação, ela está em análise e será resolvida em até 24h. Suporte por DM no X @matheus_no_x.', 'Não envie outro pagamento do mesmo hash.'],
            'confirm_optin' => ['Confirme seu e-mail', 'Você pediu para receber novidades do Odysseus Tradyn.', 'O clique abaixo confirma. Sem o clique, nada de oferta é enviado.'],
            'admin_sale' => ['Venda ativada', 'Pedido ' . $plan . ' de ' . $amount . ' USDC foi ativado.', 'Confira o recibo no Polygonscan.'],
            'admin_review' => ['Pagamento para você decidir', 'Um pagamento ficou em análise. Plano ' . $plan . ', valor ' . $amount . ' USDC.', 'No admin: ativar, ativar como outro plano, ou marcar para reembolso.'],
            'campaign' => [(string) ($d['subject'] ?? 'Odysseus Tradyn'), (string) ($d['body'] ?? ''), ''],
        ],
        'es' => [
            'welcome' => ['Bienvenido a Odysseus Tradyn', 'Tu plan ' . $plan . ' está activo. Importe pagado: ' . $amount . ' USDC. Inicio: ' . $start . '. Fin: ' . $end . '.',
                'Autoriza Tradyn en el panel, elige los robots, empieza en paper y pasa a real solo cuando quieras. El servidor no retira de tu cartera. Puedes revocar cuando quieras. Soporte por DM en X @matheus_no_x.'],
            'authorize_reminder' => ['Falta autorizar Tradyn', 'Tu plan está activo y la autorización aún no aparece en el panel.', 'Abre el panel y autoriza.'],
            'tips' => ['Límites del primer día', 'Empieza con la parada diaria y el tamaño de orden que ya entiendes.', 'Paper muestra el flujo. Real solo después de autorizar.'],
            'upgrade_1d' => ['Tu plan de 1 día se acaba', 'Quedan unas 6 horas. Los planes de 7 y 30 días están en el panel.', 'Renovar es una compra nueva.'],
            'expiry_3d' => ['Tu plan acaba en 3 días', 'El plan ' . $plan . ' termina el ' . $end . '.', 'Renueva en el panel si quieres seguir.'],
            'expiry_1d' => ['Tu plan acaba mañana', 'El plan ' . $plan . ' termina el ' . $end . '.', 'Renueva en el panel si quieres seguir.'],
            'expired' => ['Tu plan terminó', 'Tu plan terminó y los robots quedaron en pausa.', 'El saldo sigue en tu cartera.'],
            'review' => ['Pago en revisión', 'Recibimos tu transacción. Está en revisión y se resuelve en hasta 24 h. Soporte por DM en X @matheus_no_x.', 'No envíes otro pago con el mismo hash.'],
            'confirm_optin' => ['Confirma tu correo', 'Pediste recibir novedades de Odysseus Tradyn.', 'El clic de abajo confirma. Sin el clic, no hay ofertas.'],
            'admin_sale' => ['Venta activada', 'Pedido ' . $plan . ' de ' . $amount . ' USDC activado.', 'Mira el recibo en Polygonscan.'],
            'admin_review' => ['Pago para que decidas', 'Un pago quedó en revisión. Plan ' . $plan . ', importe ' . $amount . ' USDC.', 'En el admin: activar, activar como otro plan, o marcar reembolso.'],
            'campaign' => [(string) ($d['subject'] ?? 'Odysseus Tradyn'), (string) ($d['body'] ?? ''), ''],
        ],
        'en' => [
            'welcome' => ['Welcome to Odysseus Tradyn', 'Your ' . $plan . ' plan is active. Amount paid: ' . $amount . ' USDC. Start: ' . $start . '. End: ' . $end . '.',
                'Authorize Tradyn in the panel, pick the robots, start in paper, and switch to live only when you want. The server cannot withdraw from your wallet. You can revoke any time. Support by DM on X @matheus_no_x.'],
            'authorize_reminder' => ['Authorization still missing', 'Your plan is active and the panel does not show an authorization yet.', 'Open the panel and authorize.'],
            'tips' => ['Limits for the first day', 'Start with the daily stop and the order size you already understand.', 'Paper shows the flow. Live only after you authorize.'],
            'upgrade_1d' => ['Your 1 day plan is ending', 'About 6 hours left. The 7 day and 30 day plans are in the panel.', 'Renewing is a new purchase.'],
            'expiry_3d' => ['Your plan ends in 3 days', 'Plan ' . $plan . ' ends at ' . $end . '.', 'Renew in the panel if you want to continue.'],
            'expiry_1d' => ['Your plan ends tomorrow', 'Plan ' . $plan . ' ends at ' . $end . '.', 'Renew in the panel if you want to continue.'],
            'expired' => ['Your plan has ended', 'Your plan ended and the robots were paused.', 'The balance stays in your wallet.'],
            'confirm_optin' => ['Confirm your email', 'You asked to hear from Odysseus Tradyn.', 'The link below confirms. Without the click, no offers are sent.'],
            'review' => ['Payment under review', 'We received your transaction. It is under review and will be resolved within 24 h. Support by DM on X @matheus_no_x.', 'Do not send another payment with the same hash.'],
            'admin_sale' => ['Sale activated', 'Order ' . $plan . ' for ' . $amount . ' USDC is active.', 'Check the receipt on Polygonscan.'],
            'admin_review' => ['Payment needs your decision', 'A payment is under review. Plan ' . $plan . ', amount ' . $amount . ' USDC.', 'In admin: activate, activate as another plan, or mark for refund.'],
            'campaign' => [(string) ($d['subject'] ?? 'Odysseus Tradyn'), (string) ($d['body'] ?? ''), ''],
        ],
    ];
    $row = $L[$lang][$template] ?? $L['pt']['welcome'];
    if ($template === 'campaign') {
        $row[1] = nl2br(htmlspecialchars($row[1], ENT_QUOTES, 'UTF-8'));
    }
    $button = '';
    $buttonText = '';
    if ($template === 'confirm_optin' && $confirm !== '') {
        $button = $btn($confirm, $lang === 'en' ? 'Confirm' : ($lang === 'es' ? 'Confirmar' : 'Confirmar'));
        $buttonText = $confirm;
    } elseif ($template === 'campaign' && !empty($d['button_url'])) {
        $button = $btn(htmlspecialchars((string) $d['button_url'], ENT_QUOTES, 'UTF-8'), (string) ($d['button_label'] ?? 'Abrir'));
        $buttonText = (string) $d['button_url'];
    } elseif (!in_array($template, ['admin_sale', 'admin_review', 'confirm_optin'], true)) {
        $label = $lang === 'en' ? 'Open panel' : ($lang === 'es' ? 'Abrir panel' : 'Abrir painel');
        $button = $btn($panel, $label);
        $buttonText = (string) ($d['panel_url'] ?? 'https://tradyn.odysseusia.com/cliente');
    }
    $html = '<p>' . $row[1] . '</p><p>' . $row[2] . '</p>' . $scanLine . $button;
    $text = $row[0] . "\n" . strip_tags($row[1]) . "\n" . strip_tags($row[2]) . "\n" . $buttonText;
    if ($scan !== '') {
        $text .= "\n" . ($d['tx_url'] ?? '');
    }
    return ['subject' => $row[0], 'html' => $html, 'text' => $text];
}
