<?php
declare(strict_types=1);

function tradyn_totp_file(): string
{
    return dirname(tradyn_config_path()) . '/admin-totp.json';
}

function tradyn_base32_encode(string $raw): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    $len = strlen($raw);
    for ($i = 0; $i < $len; $i++) {
        $bits .= str_pad(decbin(ord($raw[$i])), 8, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 5) as $chunk) {
        if (strlen($chunk) < 5) {
            $chunk = str_pad($chunk, 5, '0', STR_PAD_RIGHT);
        }
        $out .= $alphabet[bindec($chunk)];
    }
    return $out;
}

function tradyn_base32_decode(string $text): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $text = strtoupper(preg_replace('/[^A-Z2-7]/', '', $text) ?? '');
    $bits = '';
    $len = strlen($text);
    for ($i = 0; $i < $len; $i++) {
        $pos = strpos($alphabet, $text[$i]);
        if ($pos === false) {
            continue;
        }
        $bits .= str_pad(decbin($pos), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $chunk) {
        if (strlen($chunk) === 8) {
            $out .= chr(bindec($chunk));
        }
    }
    return $out;
}

function tradyn_totp_code(string $secret, ?int $at = null): string
{
    $counter = intdiv($at ?? time(), 30);
    $msg = pack('N2', 0, $counter);
    $hash = hash_hmac('sha1', $msg, tradyn_base32_decode($secret), true);
    $offset = ord($hash[19]) & 0x0f;
    $piece = unpack('N', substr($hash, $offset, 4));
    $bin = (is_array($piece) ? (int) $piece[1] : 0) & 0x7fffffff;
    return str_pad((string) ($bin % 1000000), 6, '0', STR_PAD_LEFT);
}

function tradyn_totp_ok(string $secret, string $code): bool
{
    $code = preg_replace('/\s+/', '', $code) ?? '';
    if (!preg_match('/^\d{6}$/', $code)) {
        return false;
    }
    foreach ([-1, 0, 1] as $skew) {
        if (hash_equals(tradyn_totp_code($secret, time() + ($skew * 30)), $code)) {
            return true;
        }
    }
    return false;
}

/** @return array{secret:string,recovery:list<string>,confirmed:bool}|null */
function tradyn_totp_read(): ?array
{
    $path = tradyn_totp_file();
    if (!is_file($path)) {
        return null;
    }
    $raw = file_get_contents($path);
    $data = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($data) || !is_string($data['secret'] ?? null)) {
        return null;
    }
    $recovery = [];
    foreach ($data['recovery'] ?? [] as $hash) {
        if (is_string($hash) && $hash !== '') {
            $recovery[] = $hash;
        }
    }
    return [
        'secret' => $data['secret'],
        'recovery' => $recovery,
        'confirmed' => !empty($data['confirmed']),
    ];
}

/** @param array{secret:string,recovery:list<string>,confirmed:bool} $state */
function tradyn_totp_write(array $state): void
{
    $path = tradyn_totp_file();
    $dir = dirname($path);
    if (!is_dir($dir) && !mkdir($dir, 0700, true) && !is_dir($dir)) {
        tradyn_fail(500, 'servidor');
    }
    $json = json_encode([
        'secret' => $state['secret'],
        'recovery' => array_values($state['recovery']),
        'confirmed' => $state['confirmed'],
    ], JSON_UNESCAPED_SLASHES);
    if (!is_string($json) || file_put_contents($path, $json, LOCK_EX) === false) {
        tradyn_fail(500, 'servidor');
    }
    @chmod($path, 0600);
}

/** @return array{url:string,codes:list<string>} */
function tradyn_totp_begin(): array
{
    $existing = tradyn_totp_read();
    if ($existing !== null && !$existing['confirmed']) {
        return [
            'url' => tradyn_totp_url($existing['secret']),
            'codes' => [],
        ];
    }
    $secret = tradyn_base32_encode(random_bytes(20));
    $plain = [];
    $hashes = [];
    for ($i = 0; $i < 8; $i++) {
        $code = strtoupper(bin2hex(random_bytes(5)));
        $plain[] = $code;
        $hashes[] = password_hash($code, PASSWORD_DEFAULT);
    }
    tradyn_totp_write([
        'secret' => $secret,
        'recovery' => $hashes,
        'confirmed' => false,
    ]);
    return ['url' => tradyn_totp_url($secret), 'codes' => $plain];
}

function tradyn_totp_url(string $secret): string
{
    return 'otpauth://totp/Tradyn:central?secret=' . rawurlencode($secret)
        . '&issuer=Tradyn&digits=6&period=30';
}

function tradyn_totp_confirm(): void
{
    $state = tradyn_totp_read();
    if ($state === null) {
        tradyn_fail(401, 'codigo');
    }
    $state['confirmed'] = true;
    tradyn_totp_write($state);
}

function tradyn_totp_use_recovery(string $code): bool
{
    $state = tradyn_totp_read();
    if ($state === null) {
        return false;
    }
    $code = strtoupper(preg_replace('/\s+/', '', $code) ?? '');
    if ($code === '') {
        return false;
    }
    foreach ($state['recovery'] as $i => $hash) {
        if (password_verify($code, $hash)) {
            array_splice($state['recovery'], $i, 1);
            tradyn_totp_write($state);
            return true;
        }
    }
    return false;
}
