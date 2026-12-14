<?php
declare(strict_types=1);

/**
 * Copie este arquivo para fora do public_html.
 * Caminho padrao lido por api/_bootstrap.php:
 *   <pai do repositorio>/tradyn-config/config.php
 * No PC do Matheus isso e C:\Users\mathe\Documents\tradyn-config\config.php
 * Outro caminho: variavel de ambiente TRADYN_CONFIG.
 *
 * Nunca versione o config.php real. Os valores abaixo sao falsos.
 * Gere o hash do admin com: php -r "echo password_hash('sua-senha', PASSWORD_DEFAULT), PHP_EOL;"
 *
 * PRIVY_VERIFICATION_KEY e a chave publica ES256 do painel Privy (dashboard > App Settings >
 * Verification Key). Cole somente essa chave publica aqui. O App Secret nao vai neste arquivo
 * nem no site: o App Secret fica somente no backend Privy e nunca e exposto ao cliente.
 *
 * ENGINE_SHARED_SECRET e um segredo aleatorio compartilhado entre este servidor PHP e o motor
 * do bot. Use pelo menos 32 bytes aleatorios em hex. Nunca reutilize entre ambientes.
 */

define('DB_HOST', 'localhost');
define('DB_NAME', 'tradyn_exemplo');
define('DB_USER', 'tradyn_exemplo');
define('DB_PASS', 'troque-esta-senha');
define('LICENSE_SECRET', 'troque-este-segredo-longo');
define('ADMIN_PASSWORD_HASH', '$2y$10$troque.este.hash.gerado.com.password_hash');
define('POLYGONSCAN_BASE', 'https://polygonscan.com');
define('PRIVY_APP_ID', 'TROQUE_APP_ID');
define('PRIVY_VERIFICATION_KEY', "-----BEGIN PUBLIC KEY-----\nTROQUE_ESTA_CHAVE_COM_A_CHAVE_ES256_DO_PAINEL_PRIVY\n-----END PUBLIC KEY-----\n");
define('ENGINE_SHARED_SECRET', 'troque-este-segredo-do-motor');

// Carteira que recebe o USDC da licenca. O site le este valor pela API, nao de um texto fixo.
define('TRADYN_RECEIVER', '0x0000000000000000000000000000000000000000');

// Dois RPCs da Polygon. Se o primeiro cair, o PHP usa o segundo.
define('POLYGON_RPC_PRIMARY', 'https://polygon-rpc.com');
define('POLYGON_RPC_BACKUP', 'https://polygon-bor-rpc.publicnode.com');

// USDC nativo da Circle na Polygon. USDC.e nao ativa sozinho: vai para analise.
// https://developers.circle.com/stablecoins/usdc-contract-addresses
define('USDC_POLYGON', '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359');
define('USDC_E_POLYGON', '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174');

// SMTP da Hostinger. Senha somente no config.php real, nunca neste exemplo.
define('SMTP_HOST', '');
define('SMTP_PORT', '465');
define('SMTP_USER', '');
define('SMTP_PASS', '');
define('SMTP_FROM', '');
define('MAIL_TO_ADMIN', '');

// Segredo do cron HTTP. Vazio: o cron so roda pela linha de comando.
define('CRON_SECRET', '');
