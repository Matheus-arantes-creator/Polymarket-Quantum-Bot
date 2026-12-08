import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { GrokClient } from '../src/ai/grok/client.ts';
import { ProbabilityEstimator } from '../src/ai/grok/probability-estimator.ts';
import { env } from '../src/config/env.ts';
import { TradingEngine } from '../src/core/engine.ts';
import { Geoblock } from '../src/core/geoblock.ts';
import type { BaseStrategy } from '../src/strategies/base.ts';
import type { Market, OrderIntent, Signal } from '../src/types/index.ts';

const ESTIMATE = {
  probability: 0.62,
  confidence: 0.55,
  reasoning: 'independent read of the public record',
  sources: ['https://example.com/record'],
};

const PRICE = 0.37;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function okBody(): unknown {
  return {
    output: [
      {
        type: 'message',
        content: [{ type: 'output_text', text: JSON.stringify(ESTIMATE) }],
      },
    ],
  };
}

function market(): Market {
  return {
    id: 'mkt-1',
    conditionId: 'cond-1',
    question: 'Will the committee publish the report?',
    endDate: '2026-12-31T00:00:00Z',
    active: true,
    closed: false,
    tokens: [{ tokenId: 'tok-yes', outcome: 'YES' }],
    yesPrice: PRICE,
    noPrice: 0.63,
    raw: { description: 'Resolves YES if the official record shows publication.' },
  };
}

function signal(): Signal {
  return {
    strategyId: 'arb',
    marketId: 'mkt-1',
    conditionId: 'cond-1',
    tokenId: 'tok-yes',
    side: 'BUY',
    price: 0.5,
    sizeUsd: 5,
    sizeShares: 10,
    edge: 0.25,
    confidence: 0.8,
    reason: 'sum of asks',
    orderType: 'GTC',
    preferMaker: true,
    createdAt: 1,
  };
}

function client(fetchImpl: typeof fetch, enabled = true): GrokClient {
  return new GrokClient({
    apiKey: 'test-key',
    model: 'grok-4.7',
    enabled,
    mode: 'shadow',
    timeoutMs: 20_000,
    retries: 0,
    retryDelayMs: 0,
    fetchImpl,
  });
}

function estimator(
  fetchImpl: typeof fetch,
  extra: {
    enabled?: boolean;
    mode?: 'shadow' | 'veto' | 'ensemble';
    maxCallsPerHour?: number;
    now?: () => number;
    dir?: string;
  } = {},
): ProbabilityEstimator {
  return new ProbabilityEstimator({
    client: client(fetchImpl, extra.enabled ?? true),
    enabled: extra.enabled ?? true,
    mode: extra.mode ?? 'shadow',
    maxCallsPerHour: extra.maxCallsPerHour ?? 30,
    dataDir: extra.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'grok-shadow-')),
    now: extra.now,
  });
}

test('estimate asks for ProbabilityEstimate with search tools and omits the price', async () => {
  const seen: Array<Record<string, unknown>> = [];
  const fetchImpl: typeof fetch = async (_url, init) => {
    seen.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    return jsonResponse(okBody());
  };
  const row = {
    marketId: 'mkt-1',
    question: 'Will the committee publish the report?',
    resolutionRules: 'Resolves YES if the official record shows publication.',
    endDate: '2026-12-31T00:00:00Z',
    price: PRICE,
    botProbability: 0.46,
  };
  const result = await estimator(fetchImpl).estimate(row);
  assert.equal(result?.probability, 0.62);
  assert.equal(seen.length, 1);
  const input = String(seen[0].input);
  assert.match(input, /Will the committee publish the report/);
  assert.match(input, /official record shows publication/);
  assert.match(input, /2026-12-31T00:00:00Z/);
  assert.equal(input.includes(String(PRICE)), false);
  assert.equal(input.includes('0.46'), false);
  assert.equal(input.includes('0.41'), false);
  assert.deepEqual(seen[0].tools, [{ type: 'web_search' }, { type: 'x_search' }]);
  const text = seen[0].text as { format: { name: string } };
  assert.equal(text.format.name, 'ProbabilityEstimate');
});

test('shadow record writes one jsonl line and a second market stops at the hourly cap', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-shadow-'));
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(okBody());
  };
  let now = 1_700_000_000_000;
  const grok = estimator(fetchImpl, { dir, maxCallsPerHour: 1, now: () => now });
  const first = {
    marketId: 'mkt-1',
    question: 'Will the committee publish the report?',
    resolutionRules: 'Resolves YES if the official record shows publication.',
    endDate: '2026-12-31T00:00:00Z',
    price: PRICE,
    botProbability: 0.46,
  };
  const line = await grok.record(first);
  assert.equal(calls, 1);
  assert.equal(line?.grokProbability, 0.62);
  assert.equal(line?.confidence, 0.55);
  assert.deepEqual(line?.sources, ESTIMATE.sources);
  assert.equal(line?.price, PRICE);
  assert.equal(line?.botProbability, 0.46);

  const again = await grok.record({ ...first, marketId: 'mkt-2' });
  assert.equal(again, null);
  assert.equal(calls, 1);

  const raw = fs.readFileSync(path.join(dir, 'grok-shadow.jsonl'), 'utf8').trim().split('\n');
  assert.equal(raw.length, 1);
  const parsed = JSON.parse(raw[0]) as Record<string, unknown>;
  assert.equal(parsed.marketId, 'mkt-1');
  assert.equal(parsed.price, PRICE);
  assert.equal(parsed.botProbability, 0.46);
  assert.equal(parsed.grokProbability, 0.62);
  assert.equal(parsed.confidence, 0.55);
  assert.deepEqual(parsed.sources, ESTIMATE.sources);
  assert.equal(typeof parsed.timestamp, 'string');

  now += 60 * 60 * 1000 + 1;
  const later = await grok.record({ ...first, marketId: 'mkt-2' });
  assert.equal(later?.marketId, 'mkt-2');
  assert.equal(calls, 2);
});

test('disabled and non-shadow modes do not call fetch', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    throw new Error('network must not be used');
  };
  const row = {
    marketId: 'mkt-1',
    question: 'Will the committee publish the report?',
    resolutionRules: 'Rules.',
    price: PRICE,
    botProbability: 0.5,
  };
  assert.equal(await estimator(fetchImpl, { enabled: false }).record(row), null);
  const veto = estimator(fetchImpl, { mode: 'veto' });
  veto.note([market()], [signal()]);
  await veto.whenIdle();
  assert.equal(calls, 0);
});

test('shadow in the hot loop does not change orders', { timeout: 5_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-shadow-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-state-'));
  const previousDataDir = env.DATA_DIR;
  env.DATA_DIR = stateDir;

  const trace: string[] = [];
  const orders: OrderIntent[] = [];
  let requestInput = '';
  let requestTools: unknown;
  let release: ((response: Response) => void) | null = null;
  const fetchImpl: typeof fetch = async (_url, init) => {
    trace.push('fetch');
    const body = JSON.parse(String(init?.body)) as { input?: string; tools?: unknown };
    requestInput = String(body.input);
    requestTools = body.tools;
    return new Promise<Response>((resolve) => {
      release = resolve;
    });
  };

  const live = signal();
  const before = structuredClone(live);
  const grok = estimator(fetchImpl, { dir });
  const engine = new TradingEngine(grok, undefined, Geoblock.open());
  engine.scanner.marketsHot = async () => [market()];
  engine.scanner.hydrateBooks = async () => {};
  engine.strategies = [
    {
      id: 'arb',
      getConfig: () => ({ enabled: true }),
      getState: () => ({ strategyId: 'arb' }),
      evaluate: async () => [live],
    } as unknown as BaseStrategy,
  ];
  engine.risk.evaluate = () => ({ allowed: true, reason: 'ok', adjustedSizeUsd: 5 });
  engine.executor.execute = async (intent) => {
    trace.push('execute');
    orders.push(structuredClone(intent));
    return null;
  };
  const tickDone = engine.tick();

  try {
    const winner = await Promise.race([
      tickDone.then(() => 'tick' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 500)),
    ]);
    assert.equal(winner, 'tick');
    assert.deepEqual(trace, ['execute', 'fetch']);
    assert.equal(requestInput.includes(String(PRICE)), false);
    assert.deepEqual(requestTools, [{ type: 'web_search' }, { type: 'x_search' }]);
    assert.equal(orders.length, 1);
    assert.equal(orders[0].price, 0.5);
    assert.equal(orders[0].edge, 0.25);
    assert.equal(orders[0].side, 'BUY');
    assert.equal(orders[0].sizeUsd, 5);
    assert.deepEqual(live, before);
    const snap = structuredClone(orders);

    assert.ok(release);
    release(jsonResponse(okBody()));
    await grok.whenIdle();

    assert.deepEqual(trace, ['execute', 'fetch']);
    assert.deepEqual(orders, snap);
    assert.deepEqual(live, before);
    assert.equal(engine.lastExecuted, 0);

    const parsed = JSON.parse(
      fs.readFileSync(path.join(dir, 'grok-shadow.jsonl'), 'utf8').trim(),
    ) as { price: number; botProbability: number; grokProbability: number; marketId: string };
    assert.equal(parsed.marketId, 'mkt-1');
    assert.equal(parsed.price, PRICE);
    assert.equal(parsed.botProbability, 0.75);
    assert.equal(parsed.grokProbability, 0.62);
  } finally {
    release?.(jsonResponse(okBody()));
    await tickDone.catch(() => {});
    await grok.whenIdle().catch(() => {});
    engine.state.close();
    env.DATA_DIR = previousDataDir;
  }
});
