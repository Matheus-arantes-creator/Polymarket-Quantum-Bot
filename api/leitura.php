<?php
declare(strict_types=1);

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'GET') {
    http_response_code(405);
    header('Content-Type: application/json; charset=utf-8');
    echo '{"events":[]}';
    exit;
}

$cacheDir = __DIR__ . '/cache';
if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0755, true);
}
$file = $cacheDir . '/leitura-board.json';

/** @return array{body:?string,http:int,errno:int} */
function leitura_probe(string $url): array
{
    if (!function_exists('curl_init')) {
        return ['body' => null, 'http' => 0, 'errno' => -1];
    }
    $ch = curl_init($url);
    if ($ch === false) {
        return ['body' => null, 'http' => 0, 'errno' => -2];
    }
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_ENCODING => '',
        CURLOPT_HTTPHEADER => ['Accept: application/json', 'User-Agent: TradynLeitura/1.0'],
    ]);
    $fetched = curl_exec($ch);
    $code = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $errno = (int) curl_errno($ch);
    curl_close($ch);
    $body = is_string($fetched) && $fetched !== '' ? $fetched : null;
    return ['body' => $body, 'http' => $code, 'errno' => $errno];
}

function leitura_list(mixed $value): array
{
    if (is_array($value)) {
        return $value;
    }
    if (is_string($value)) {
        $parsed = json_decode($value, true);
        return is_array($parsed) ? $parsed : [];
    }
    return [];
}

function leitura_yes(array $market): ?float
{
    $names = leitura_list($market['outcomes'] ?? []);
    $prices = leitura_list($market['outcomePrices'] ?? []);
    $yesAt = 0;
    foreach ($names as $index => $name) {
        $low = strtolower((string) $name);
        if ($low === 'yes' || $low === 'up') {
            $yesAt = (int) $index;
            break;
        }
    }
    $raw = $prices[$yesAt] ?? null;
    if (!is_numeric($raw)) {
        return null;
    }
    $yes = (float) $raw;
    if ($yes < 0.08 || $yes > 0.92) {
        return null;
    }
    return $yes;
}

function leitura_volume(array $market): float
{
    foreach (['volume24hr', 'volumeNum', 'volume'] as $key) {
        if (is_numeric($market[$key] ?? null)) {
            return (float) $market[$key];
        }
    }
    return 0.0;
}

function leitura_fetch(string $url): ?string
{
    $probe = leitura_probe($url);
    if ($probe['body'] === null || $probe['http'] < 200 || $probe['http'] >= 300) {
        return null;
    }
    return $probe['body'];
}

function leitura_send(string $body, bool $cached): void
{
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: public, max-age=60');
    header('X-Tradyn-Cache: ' . ($cached ? 'hit' : 'miss'));
    if (!isset($_GET['resumo'])) {
        echo $body;
        exit;
    }
    $data = json_decode($body, true);
    $events = is_array($data['events'] ?? null) ? $data['events'] : [];
    $first = $events[0] ?? [];
    $title = is_array($first) ? (string) ($first['title'] ?? '') : '';
    $token = '';
    if (is_array($first)) {
        $markets = $first['markets'] ?? [];
        $market = is_array($markets) ? ($markets[0] ?? null) : null;
        if (is_array($market)) {
            $ids = $market['clobTokenIds'] ?? '';
            $rawIds = is_string($ids) ? $ids : (string) json_encode($ids);
            if (preg_match('/\d{8,120}/', $rawIds, $match) === 1) {
                $token = $match[0];
            }
        }
    }
    $clobHttp = 0;
    $dataHttp = 0;
    $points = 0;
    if (preg_match('/^\d{8,120}$/', $token) === 1) {
        $legacy = leitura_probe('https://clob.polymarket.com/prices-history?market=' . rawurlencode($token) . '&interval=1d&fidelity=15');
        $clobHttp = $legacy['http'];
        $fresh = leitura_probe('https://data-api.polymarket.com/v2/prices-history?token_id=' . rawurlencode($token) . '&interval=1d');
        $dataHttp = $fresh['http'];
        $hist = is_string($fresh['body']) ? json_decode($fresh['body'], true) : null;
        $points = is_array($hist['data'] ?? null) ? count($hist['data']) : 0;
    }
    echo json_encode([
        'gamma' => [
            'ok' => count($events) > 0,
            'events' => count($events),
            'sample' => $title,
            'cached' => $cached,
        ],
        'clob' => ['ok' => false, 'http' => $clobHttp, 'points' => 0],
        'historico' => ['ok' => $points > 0, 'http' => $dataHttp, 'points' => $points],
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$fresh = is_file($file) && (time() - (int) filemtime($file)) < 60;
if ($fresh && !isset($_GET['resumo'])) {
    leitura_send((string) file_get_contents($file), true);
}

$urls = [
    'https://gamma-api.polymarket.com/events?active=true&closed=false&order=volume24hr&ascending=false&limit=20',
    'https://gamma-api.polymarket.com/events?active=true&closed=false&tag_slug=up-or-down&order=volume24hr&ascending=false&limit=20',
];
$events = [];
$seen = [];
foreach ($urls as $url) {
    $raw = leitura_fetch($url);
    $parsed = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($parsed)) {
        continue;
    }
    foreach ($parsed as $event) {
        if (!is_array($event)) {
            continue;
        }
        $slug = (string) ($event['slug'] ?? '');
        if ($slug === '' || isset($seen[$slug])) {
            continue;
        }
        $markets = is_array($event['markets'] ?? null) ? $event['markets'] : [];
        $best = null;
        $bestVolume = -1.0;
        foreach ($markets as $market) {
            if (!is_array($market) || leitura_yes($market) === null) {
                continue;
            }
            $volume = leitura_volume($market);
            $label = strtolower((string) ($market['groupItemTitle'] ?? ''));
            if (preg_match('/o\\/u|\\bover\\b|\\bunder\\b|spread|handicap|set \\d/', $label) === 1) {
                $volume *= 0.05;
            }
            if ($volume > $bestVolume) {
                $bestVolume = $volume;
                $best = $market;
            }
        }
        if ($best === null) {
            continue;
        }
        $seen[$slug] = true;
        $events[] = [
            'slug' => $slug,
            'title' => $event['title'] ?? '',
            'image' => $event['image'] ?? ($event['icon'] ?? ''),
            'volume24hr' => $event['volume24hr'] ?? ($event['volume'] ?? 0),
            'endDate' => $event['endDate'] ?? '',
            'markets' => [[
                'groupItemTitle' => $best['groupItemTitle'] ?? '',
                'outcomes' => $best['outcomes'] ?? [],
                'outcomePrices' => $best['outcomePrices'] ?? [],
                'clobTokenIds' => $best['clobTokenIds'] ?? '',
                'volume24hr' => $best['volume24hr'] ?? null,
                'volume' => $best['volume'] ?? null,
                'volumeNum' => $best['volumeNum'] ?? null,
                'endDate' => $best['endDate'] ?? '',
                'image' => $best['image'] ?? '',
                'icon' => $best['icon'] ?? '',
                'bestBid' => $best['bestBid'] ?? null,
                'bestAsk' => $best['bestAsk'] ?? null,
            ]],
        ];
    }
}

$elonSlug = 'elon-musk-of-tweets-december-8-december-15-2026';
$hasElon = false;
foreach ($events as $event) {
    if (($event['slug'] ?? '') === $elonSlug) {
        $hasElon = true;
        break;
    }
}
if (!$hasElon) {
    $rawElon = leitura_fetch('https://gamma-api.polymarket.com/events?slug=' . rawurlencode($elonSlug));
    $parsedElon = is_string($rawElon) ? json_decode($rawElon, true) : null;
    $extraElon = is_array($parsedElon) ? ($parsedElon[0] ?? null) : null;
    if (is_array($extraElon) && ($extraElon['slug'] ?? '') === $elonSlug) {
        $events[] = $extraElon;
    }
}

if ($events !== []) {
    $out = json_encode(['events' => $events], JSON_UNESCAPED_UNICODE);
    if (is_string($out)) {
        @file_put_contents($file, $out, LOCK_EX);
        leitura_send($out, false);
    }
}

if (is_file($file)) {
    leitura_send((string) file_get_contents($file), true);
}

header('Content-Type: application/json; charset=utf-8');
echo '{"events":[]}';
