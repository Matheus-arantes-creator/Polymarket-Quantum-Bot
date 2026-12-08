import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { GrokClient } from '../src/ai/grok/client.ts';
import { GrokGuard, blendYesProbability } from '../src/ai/grok/guard.ts';
import { ProbabilityEstimator } from '../src/ai/grok/probability-estimator.ts';
import { env } from '../src/config/env.ts';
import { TradingEngine } from '../src/core/engine.ts';
import { Geoblock } from '../src/core/geoblock.ts';
import type { BaseStrategy } from '../src/strategies/base.ts';
import type { Market, OrderIntent, Signal } from '../src/types/index.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function okBody(probability: number, confidence: number): unknown {
  return {
    output_text: JSON.stringify({
      probability,
      confidence,
      reasoning: 'independent read',
      sources: ['https://example.com/record'],
    }),
  };
}

function market(id = 'mkt-1'): Market {
  return {
    id,
    conditionId: `cond-${id}`,
    question: 'Will the committee publish the report?',
    endDate: '2026-12-31T00:00:00Z',
    active: true,
    closed: false,
    tokens: [{ tokenId: `tok-${id}`, outcome: 'YES' }],
    yesPrice: 0.37,
    noPrice: 0.63,
    raw: { description: 'Resolves YES if the official record shows publication.' },
  };
}

function order(partial: Partial<OrderIntent> = {}): OrderIntent {
  const row: OrderIntent = {
    strategyId: 'arb',
    marketId: 'mkt-1',
    conditionId: 'cond-mkt-1',
    tokenId: 'tok-mkt-1',
    side: 'BUY',
    price: 0.5,
    sizeUsd: 10,
    sizeShares: 20,
    edge: 0.25,
    confidence: 1,
    reason: 'bot edge',
    orderType: 'GTC',
    preferMaker: true,
    createdAt: 1,
    clientOrderId: 'ord-1',
    ...partial,
  };
  return row;
}

function setup(opts: {
  fetchImpl: typeof fetch;
  mode?: 'shadow' | 'veto' | 'ensemble';
  enabled?: boolean;
  maxCallsPerHour?: number;
  vetoThreshold?: number;
  minConfidence?: number;
  weight?: number;
  dir?: string;
}) {
  const dir = opts.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'grok-guard-'));
  const estimator = new ProbabilityEstimator({
    client: new GrokClient({
      apiKey: 'test-key',
      model: 'grok-4.7',
      enabled: opts.enabled ?? true,
      mode: opts.mode ?? 'veto',
      timeoutMs: 20_000,
      retries: 0,
      retryDelayMs: 0,
      fetchImpl: opts.fetchImpl,
    }),
    enabled: opts.enabled ?? true,
    mode: opts.mode ?? 'veto',
    maxCallsPerHour: opts.maxCallsPerHour ?? 30,
    dataDir: dir,
  });
  const guard = new GrokGuard({
    estimator,
    enabled: opts.enabled ?? true,
    mode: opts.mode ?? 'veto',
    vetoThreshold: opts.vetoThreshold ?? 0.15,
    minConfidence: opts.minConfidence ?? 0.6,
    weight: opts.weight ?? 0.3,
    dataDir: dir,
  });
  return { dir, estimator, guard };
}

test('veto cancels when Grok disagrees with the bet beyond the threshold', async () => {
  let calls = 0;
  let input = '';
  const fetchImpl: typeof fetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as { input?: string; tools?: unknown };
    input = String(body.input);
    assert.deepEqual(body.tools, [{ type: 'web_search' }, { type: 'x_search' }]);
    return jsonResponse(okBody(0.25, 0.6));
  };
  const { dir, guard } = setup({ fetchImpl, mode: 'veto' });
  const intent = order();
  const before = structuredClone(intent);
  const decision = await guard.review(intent, market());
  assert.equal(decision.action, 'veto');
  assert.equal(decision.sizeUsd, 0);
  assert.equal(decision.reason, 'veto: grok 0.25 contra a aposta do bot 0.75 (folga 0.50 > 0.15)');
  assert.equal(input.includes('0.37'), false);
  assert.deepEqual(intent, before);

  const again = await guard.review(intent, market());
  assert.equal(again.action, 'veto');
  assert.equal(calls, 1);

  const logged = JSON.parse(fs.readFileSync(path.join(dir, 'grok-guard.jsonl'), 'utf8').trim().split('\n')[0]) as {
    action: string;
    reason: string;
    sizeBefore: number;
    sizeAfter: number;
  };
  assert.equal(logged.action, 'veto');
  assert.equal(logged.reason, decision.reason);
  assert.equal(logged.sizeBefore, 10);
  assert.equal(logged.sizeAfter, 0);
});

test('veto keeps the order at the threshold and when confidence is low', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(okBody(0.5, 1));
  };
  const onTheLine = setup({
    fetchImpl,
    vetoThreshold: 0.125,
    minConfidence: 0.6,
  });
  const exact = await onTheLine.guard.review(order({ edge: 0.125 }), market());
  assert.equal(exact.action, 'allow');
  assert.equal(exact.sizeUsd, 10);
  assert.match(exact.reason, /dentro de 0.13/);

  const low = setup({
    fetchImpl: async () => {
      calls += 1;
      return jsonResponse(okBody(0.25, 0.5));
    },
    minConfidence: 0.6,
  });
  const soft = await low.guard.review(order(), market());
  assert.equal(soft.action, 'allow');
  assert.equal(soft.sizeUsd, 10);
  assert.equal(soft.reason, 'confiança 0.50 abaixo de 0.60');
  assert.ok(calls >= 2);
});

test('veto uses the side of the bet, including a NO bet', async () => {
  const fetchImpl: typeof fetch = async () => jsonResponse(okBody(0.9, 0.8));
  const { guard } = setup({ fetchImpl, mode: 'veto' });
  const sellingYes = order({ side: 'SELL', price: 0.5, edge: 0.25, sizeShares: 20 });
  const decision = await guard.review(sellingYes, market());
  assert.equal(decision.action, 'veto');
  assert.equal(decision.sizeUsd, 0);
  assert.equal(decision.botProbability, 0.25);
});

test('ensemble blends, caps the weight at 0.5, and never increases size', async () => {
  const fetchFor = (probability: number): typeof fetch => async () => jsonResponse(okBody(probability, 1));
  const shrink = setup({ fetchImpl: fetchFor(0.25), mode: 'ensemble', weight: 0.25 });
  const smaller = await shrink.guard.review(order(), market());
  assert.equal(smaller.action, 'resize');
  assert.equal(smaller.finalProbability, 0.625);
  assert.equal(smaller.sizeUsd, 5);
  assert.ok(smaller.sizeUsd < 10);

  const capped = setup({ fetchImpl: fetchFor(0.25), mode: 'ensemble', weight: 0.9 });
  const half = setup({ fetchImpl: fetchFor(0.25), mode: 'ensemble', weight: 0.5 });
  const cappedDecision = await capped.guard.review(order(), market());
  const halfDecision = await half.guard.review(order(), market());
  assert.equal(cappedDecision.finalProbability, halfDecision.finalProbability);
  assert.equal(cappedDecision.finalProbability, 0.5);
  assert.equal(cappedDecision.action, 'veto');
  assert.equal(cappedDecision.sizeUsd, 0);
  assert.equal(blendYesProbability(0.75, 1, 0.25, 1, 0.9), blendYesProbability(0.75, 1, 0.25, 1, 0.5));

  const bullish = setup({ fetchImpl: fetchFor(1), mode: 'ensemble', weight: 0.5 });
  const sameSize = await bullish.guard.review(order(), market());
  assert.equal(sameSize.action, 'allow');
  assert.equal(sameSize.sizeUsd, 10);
  assert.equal(sameSize.finalProbability, 0.875);

  const quiet = setup({
    fetchImpl: async () => jsonResponse(okBody(0.25, 0)),
    mode: 'ensemble',
    weight: 0.5,
  });
  const ignored = await quiet.guard.review(order(), market());
  assert.equal(ignored.sizeUsd, 10);
  assert.equal(ignored.finalProbability, 0.75);

  const weighted = blendYesProbability(0.75, 1, 0.25, 1, 0.3);
  assert.ok(Math.abs(weighted - (0.7 * 0.75 + 0.3 * 0.25)) < 1e-12);
  assert.equal(cappedGrokWeightCheck(), 0.5);
});

function cappedGrokWeightCheck(): number {
  return blendYesProbability(0, 1, 1, 1, 0.9);
}

test('api failure and a zero bot size do not create or block an order', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    const err = new Error('timeout');
    err.name = 'TimeoutError';
    throw err;
  };
  const { guard } = setup({ fetchImpl, mode: 'veto' });
  const intent = order();
  const decision = await guard.review(intent, market());
  assert.equal(calls, 1);
  assert.equal(decision.action, 'allow');
  assert.equal(decision.sizeUsd, 10);
  assert.equal(decision.grokProbability, null);
  assert.equal(decision.reason, 'sem estimativa do grok');

  const idle = setup({
    fetchImpl: async () => {
      calls += 1;
      throw new Error('should not fetch');
    },
    mode: 'veto',
  });
  const empty = await idle.guard.review(order({ sizeUsd: 0 }), market());
  assert.equal(empty.sizeUsd, 0);
  assert.equal(empty.action, 'allow');
  assert.equal(calls, 1);
});

test('hourly cap skips Grok and leaves the bot order unchanged', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(okBody(0.25, 1));
  };
  const { guard } = setup({ fetchImpl, mode: 'veto', maxCallsPerHour: 1 });
  const first = await guard.review(order({ marketId: 'mkt-a', tokenId: 'tok-mkt-a' }), market('mkt-a'));
  const second = await guard.review(order({ marketId: 'mkt-b', tokenId: 'tok-mkt-b' }), market('mkt-b'));
  assert.equal(first.action, 'veto');
  assert.equal(second.action, 'allow');
  assert.equal(second.sizeUsd, 10);
  assert.equal(second.reason, 'sem estimativa do grok');
  assert.equal(calls, 1);
});

test('the hot loop applies veto, ensemble, failure, and the call cap', async () => {
  const previous = env.DATA_DIR;
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-state-'));
  env.DATA_DIR = stateDir;
  try {
    const veto = await runLoop({
      mode: 'veto',
      probability: 0.25,
      confidence: 0.8,
      weight: 0.3,
      orders: [signalFor('mkt-1')],
      markets: [market()],
    });
    assert.equal(veto.calls, 1);
    assert.equal(veto.executed.length, 0);

    const ensemble = await runLoop({
      mode: 'ensemble',
      probability: 0.25,
      confidence: 1,
      weight: 0.25,
      orders: [signalFor('mkt-1')],
      markets: [market()],
    });
    assert.equal(ensemble.executed.length, 1);
    assert.equal(ensemble.executed[0].sizeUsd, 5);
    assert.ok(ensemble.executed[0].sizeUsd <= 10);
    assert.equal(ensemble.executed[0].edge, 0.125);

    let failed = 0;
    const failure = await runLoop({
      mode: 'veto',
      probability: 0.25,
      confidence: 1,
      weight: 0.3,
      orders: [signalFor('mkt-1')],
      markets: [market()],
      fetchImpl: async () => {
        failed += 1;
        throw new Error('HTTP 503');
      },
    });
    assert.equal(failed, 1);
    assert.equal(failure.executed.length, 1);
    assert.equal(failure.executed[0].sizeUsd, 10);
    assert.equal(failure.executed[0].edge, 0.25);

    const cap = await runLoop({
      mode: 'veto',
      probability: 0.25,
      confidence: 1,
      weight: 0.3,
      maxCallsPerHour: 1,
      orders: [signalFor('mkt-a'), signalFor('mkt-b')],
      markets: [market('mkt-a'), market('mkt-b')],
    });
    assert.equal(cap.calls, 1);
    assert.equal(cap.executed.length, 1);
    assert.equal(cap.executed[0].marketId, 'mkt-b');
    assert.equal(cap.executed[0].sizeUsd, 10);
  } finally {
    env.DATA_DIR = previous;
  }
});

function signalFor(id: string): Signal {
  return {
    strategyId: 'arb',
    marketId: id,
    conditionId: `cond-${id}`,
    tokenId: `tok-${id}`,
    side: 'BUY',
    price: 0.5,
    sizeUsd: 10,
    sizeShares: 20,
    edge: 0.25,
    confidence: 1,
    reason: 'bot edge',
    orderType: 'GTC',
    preferMaker: true,
    createdAt: 1,
  };
}

async function runLoop(opts: {
  mode: 'veto' | 'ensemble';
  probability: number;
  confidence: number;
  weight: number;
  orders: Signal[];
  markets: Market[];
  maxCallsPerHour?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ engine: TradingEngine; executed: OrderIntent[]; calls: number }> {
  let calls = 0;
  const fetchImpl: typeof fetch =
    opts.fetchImpl ??
    (async () => {
      calls += 1;
      return jsonResponse(okBody(opts.probability, opts.confidence));
    });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-guard-'));
  const { estimator, guard } = setup({
    fetchImpl,
    mode: opts.mode,
    weight: opts.weight,
    maxCallsPerHour: opts.maxCallsPerHour ?? 30,
    dir,
  });
  const engine = new TradingEngine(estimator, guard, Geoblock.open());
  const executed: OrderIntent[] = [];
  const snapshot = opts.orders.map((row) => structuredClone(row));
  engine.scanner.marketsHot = async () => opts.markets;
  engine.scanner.hydrateBooks = async () => {};
  engine.strategies = [
    {
      id: 'arb',
      getConfig: () => ({ enabled: true }),
      getState: () => ({ strategyId: 'arb' }),
      evaluate: async () => opts.orders,
    } as unknown as BaseStrategy,
  ];
  engine.risk.evaluate = () => ({ allowed: true, reason: 'ok', adjustedSizeUsd: 10 });
  engine.executor.execute = async (intent) => {
    executed.push(structuredClone(intent));
    return null;
  };
  try {
    await engine.tick();
    assert.deepEqual(opts.orders, snapshot);
    return { engine, executed, calls };
  } finally {
    engine.state.close();
  }
}
