<?php
declare(strict_types=1);
// Email+password login foi removido. Use api/auth/privy.php com o token Privy.
require dirname(__DIR__) . '/_bootstrap.php';
tradyn_boot(false);

tradyn_fail(410, 'privy');
