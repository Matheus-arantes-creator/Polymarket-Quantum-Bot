<?php
declare(strict_types=1);

/**
 * Minimal PSR-4 autoloader for Firebase\JWT (v6.11.1).
 * Generated for Odysseus Tradyn. Do not edit manually.
 */
spl_autoload_register(static function (string $class): void {
    $prefix = 'Firebase\\JWT\\';
    $baseDir = __DIR__ . '/firebase/php-jwt/src/';
    $len = strlen($prefix);
    if (strncmp($prefix, $class, $len) !== 0) {
        return;
    }
    $relative = substr($class, $len);
    $file = $baseDir . str_replace('\\', '/', $relative) . '.php';
    if (is_file($file)) {
        require $file;
    }
});
