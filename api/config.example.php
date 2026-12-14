<?php
declare(strict_types=1);

/**
 * Copie este arquivo para fora do public_html.
 * Caminho padrão lido por api/_bootstrap.php:
 *   <pai do repositório>/tradyn-config/config.php
 * No PC do Matheus isso é C:\Users\mathe\Documents\tradyn-config\config.php
 * Outro caminho: variável de ambiente TRADYN_CONFIG.
 *
 * Nunca versione o config.php real. Os valores abaixo são falsos.
 * Gere o hash do admin com: php -r "echo password_hash('sua-senha', PASSWORD_DEFAULT), PHP_EOL;"
 * PACKAGE_ZIP é o zip do robô, também fora do public_html. Vazio até o arquivo existir.
 */

define('DB_HOST', 'localhost');
define('DB_NAME', 'tradyn_exemplo');
define('DB_USER', 'tradyn_exemplo');
define('DB_PASS', 'troque-esta-senha');
define('LICENSE_SECRET', 'troque-este-segredo-longo');
define('ADMIN_PASSWORD_HASH', '$2y$10$troque.este.hash.gerado.com.password_hash');
define('POLYGONSCAN_BASE', 'https://polygonscan.com');
define('PACKAGE_ZIP', '');
