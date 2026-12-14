<?php
declare(strict_types=1);

require_once __DIR__ . '/chain.php';

interface TradynRpc
{
    /** @param list<mixed> $params */
    public function call(string $method, array $params): mixed;
}

final class TradynRpcError extends RuntimeException
{
}

final class TradynFailoverRpc implements TradynRpc
{
    public function __construct(private TradynRpc $primary, private TradynRpc $backup)
    {
    }

    public function call(string $method, array $params): mixed
    {
        try {
            return $this->primary->call($method, $params);
        } catch (Throwable) {
            return $this->backup->call($method, $params);
        }
    }
}

final class TradynHttpRpc implements TradynRpc
{
    public function __construct(private string $url)
    {
    }

    public function call(string $method, array $params): mixed
    {
        $body = json_encode([
            'jsonrpc' => '2.0',
            'id' => 1,
            'method' => $method,
            'params' => $params,
        ]);
        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => "Content-Type: application/json\r\n",
                'content' => $body,
                'timeout' => 12,
                'ignore_errors' => true,
            ],
        ]);
        $raw = @file_get_contents($this->url, false, $ctx);
        if ($raw === false) {
            throw new TradynRpcError('rpc');
        }
        $data = json_decode($raw, true);
        if (!is_array($data) || array_key_exists('error', $data)) {
            throw new TradynRpcError('rpc');
        }
        return $data['result'] ?? null;
    }
}

final class TradynScriptRpc implements TradynRpc
{
    /** @param array<string, mixed> $responses */
    public function __construct(private array $responses, public bool $down = false)
    {
    }

    public function call(string $method, array $params): mixed
    {
        if ($this->down) {
            throw new TradynRpcError('down');
        }
        if (!array_key_exists($method, $this->responses)) {
            throw new TradynRpcError('missing');
        }
        $value = $this->responses[$method];
        if (is_callable($value)) {
            return $value($params);
        }
        return $value;
    }
}

/**
 * @return array<string, mixed>
 */
function tradyn_load_receipt(TradynRpc $rpc, string $hash): array
{
    $receipt = $rpc->call('eth_getTransactionReceipt', [$hash]);
    if (!is_array($receipt)) {
        return [];
    }
    $blockHex = (string) ($receipt['blockNumber'] ?? '0x0');
    $block = $rpc->call('eth_getBlockByNumber', [$blockHex, false]);
    if (is_array($block) && isset($block['timestamp'])) {
        $receipt['blockTimestamp'] = tradyn_hex_int((string) $block['timestamp']);
    }
    return $receipt;
}

function tradyn_head_block(TradynRpc $rpc): int
{
    return tradyn_hex_int((string) $rpc->call('eth_blockNumber', []));
}

function tradyn_finalized_block(TradynRpc $rpc): ?int
{
    try {
        $block = $rpc->call('eth_getBlockByNumber', ['finalized', false]);
    } catch (Throwable) {
        return null;
    }
    if (!is_array($block) || !isset($block['number'])) {
        return null;
    }
    return tradyn_hex_int((string) $block['number']);
}
