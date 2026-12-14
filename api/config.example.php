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
