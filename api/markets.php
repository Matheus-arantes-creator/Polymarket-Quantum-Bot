<?php
declare(strict_types=1);
require __DIR__ . '/_bootstrap.php';
tradyn_boot(false);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    tradyn_fail(405, 'metodo');
}

const TRADYN_GAMMA = 'https://gamma-api.polymarket.com/events?active=true&closed=false&tag_slug=up-or-down&order=startDate&ascending=false&limit=60';

$cache = __DIR__ . '/cache/gamma-updown.json';
$fresh = is_file($cache) && (time() - (int) filemtime($cache)) < 30;
if ($fresh) {
    header('Cache-Control: public, max-age=30');
    readfile($cache);
    exit;
}

$body = null;
if (function_exists('curl_init')) {
    $ch = curl_init(TRADYN_GAMMA);
    if ($ch !== false) {
        curl_setopt_array($ch, [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT => 8,
            CURLOPT_FOLLOWLOCATION => false,
        ]);
        $fetched = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        if (is_string($fetched) && $code >= 200 && $code < 300) {
            $body = $fetched;
        }
    }
}

if ($body === null) {
    $ctx = stream_context_create(['http' => ['timeout' => 8, 'ignore_errors' => true]]);
    $fetched = @file_get_contents(TRADYN_GAMMA, false, $ctx);
    if (is_string($fetched) && $fetched !== '') {
        $body = $fetched;
    }
}

if ($body !== null && json_decode($body) !== null) {
    file_put_contents($cache, $body, LOCK_EX);
    header('Cache-Control: public, max-age=30');
    echo $body;
    exit;
}

if (is_file($cache)) {
    header('Cache-Control: public, max-age=15');
    readfile($cache);
    exit;
}

tradyn_fail(502, 'gamma');
