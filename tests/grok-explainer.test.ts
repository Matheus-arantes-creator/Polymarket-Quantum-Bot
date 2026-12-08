import test from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { GrokClient } from '../src/ai/grok/client.ts';
import { GrokGuard } from '../src/ai/grok/guard.ts';
import { ProbabilityEstimator } from '../src/ai/grok/probability-estimator.ts';
import { TradeExplainer, type TradeExplanationInput } from '../src/ai/grok/trade-explainer.ts';
import { env } from '../src/config/env.ts';
import { Geoblock } from '../src/core/geoblock.ts';
import { TradingEngine } from '../src/core/engine.ts';
import type { BaseStrategy } from '../src/strategies/base.ts';
import type { Fill, Market, OrderIntent, Signal, StrategyState } from '../src/types/index.ts';

const SENTENCE = 'Bought YES because the bot probability was above the price.';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function explanationBody(text: string): unknown {
  return { output_text: JSON.stringify({ explanation: text }) };
}

function probabilityBody(probability: number, confidence: number): unknown {
  return {
    output_text: JSON.stringify({
      probability,
      confidence,
      reasoning: 'already known',
      sources: ['https://example.com/record'],
    }),
  };
}

function input(partial: Partial<TradeExplanationInput> = {}): TradeExplanationInput {
  return {
    marketId: 'mkt-1',
    action: 'sent',
    question: 'Will the report be published?',
    side: 'BUY',
    price: 0.5,
    sizeUsd: 5,
    reason: 'bot edge',
    botProbability: 0.75,
    grokProbability: null,
    ...partial,
  };
}

function wire(opts: {
  fetchImpl: typeof fetch;
  enabled?: boolean;
  maxCallsPerHour?: number;
  mode?: 'shadow' | 'veto' | 'ensemble';
  dir?: string;
}) {
  const dir = opts.dir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'grok-explain-'));
  const enabled = opts.enabled ?? true;
  const mode = opts.mode ?? 'veto';
  const client = new GrokClient({
    apiKey: 'test-key',
    model: 'grok-4.7',
    enabled,
    mode,
    timeoutMs: 20_000,
    retries: 0,
    retryDelayMs: 0,
    fetchImpl: opts.fetchImpl,
  });
  const estimator = new ProbabilityEstimator({
    client,
    enabled,
    mode,
    maxCallsPerHour: opts.maxCallsPerHour ?? 30,
    dataDir: dir,
  });
  const explainer = new TradeExplainer({
    client,
    estimator,
    enabled,
    dataDir: dir,
  });
  return { dir, client, estimator, explainer };
}

test('GROK_ENABLED=false does not call fetch or write a line', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    throw new Error('network must not be used');
  };
  const { explainer } = wire({ fetchImpl, enabled: false });
  explainer.note(input());
  await explainer.whenIdle();
  assert.equal(calls, 0);
});

test('explanation uses logged facts only, skips tools, and stays within 280 characters', async () => {
  let tools: unknown = 'missing';
  let prompt = '';
  const fetchImpl: typeof fetch = async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as { input?: string; tools?: unknown };
    prompt = String(body.input);
    tools = body.tools;
    return jsonResponse(explanationBody(SENTENCE));
  };
  const { dir, explainer } = wire({ fetchImpl });
  explainer.note(input());
  await explainer.whenIdle();
  assert.equal(tools, undefined);
  assert.match(prompt, /English/);
  assert.match(prompt, /Will the report be published\?/);
  assert.match(prompt, /BUY/);
  assert.equal(prompt.includes('web_search'), false);
  assert.equal(prompt.includes('x_search'), false);
  const line = JSON.parse(fs.readFileSync(path.join(dir, 'grok-explanations.jsonl'), 'utf8').trim()) as {
    marketId: string;
    action: string;
    explanation: string;
  };
  assert.equal(line.marketId, 'mkt-1');
  assert.equal(line.action, 'sent');
  assert.equal(line.explanation, SENTENCE);
  assert.ok(line.explanation.length <= 280);
});

test('the explainer shares the hourly call cap and does not throw when it is full', async () => {
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(probabilityBody(0.4, 0.8));
  };
  const { estimator, explainer } = wire({ fetchImpl, maxCallsPerHour: 1 });
  const estimate = await estimator.consult({
    marketId: 'mkt-1',
    question: 'Will the report be published?',
    resolutionRules: 'Rules.',
    price: 0.5,
    botProbability: 0.75,
  });
  assert.ok(estimate);
  explainer.note(input());
  await explainer.whenIdle();
  assert.equal(calls, 1);
});

test('a sent order is explained without blocking the hot loop', { timeout: 5_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-explain-loop-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-explain-state-'));
  const previous = env.DATA_DIR;
  env.DATA_DIR = stateDir;
  const trace: string[] = [];
  let release: ((response: Response) => void) | null = null;
  let prompt = '';
  const fetchImpl: typeof fetch = async (_url, init) => {
    trace.push('fetch');
    const body = JSON.parse(String(init?.body)) as { input?: string; tools?: unknown };
    prompt = String(body.input);
    assert.equal(body.tools, undefined);
    return new Promise<Response>((resolve) => {
      release = resolve;
    });
  };
  const { estimator, explainer } = wire({ fetchImpl, dir, mode: 'veto' });
  const guard = new GrokGuard({
    estimator,
    enabled: false,
    mode: 'veto',
    vetoThreshold: 0.15,
    minConfidence: 0.6,
    weight: 0.3,
    dataDir: dir,
  });
  const live = signal();
  const before = structuredClone(live);
  const engine = new TradingEngine(estimator, guard, Geoblock.open(), explainer);
  engine.scanner.marketsHot = async () => [market()];
  engine.scanner.hydrateBooks = async () => {};
  engine.strategies = [strategy([live])];
  engine.risk.evaluate = () => ({ allowed: true, reason: 'ok', adjustedSizeUsd: 5 });
  engine.executor.execute = async (intent) => {
    trace.push('execute');
    return fill(intent);
  };
  const tickDone = engine.tick();
  try {
    const winner = await Promise.race([
      tickDone.then(() => 'tick' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 500)),
    ]);
    assert.equal(winner, 'tick');
    assert.deepEqual(trace, ['execute', 'fetch']);
    assert.equal(prompt.includes('web_search'), false);
    assert.deepEqual(live, before);
    assert.ok(release);
    release(jsonResponse(explanationBody(SENTENCE)));
    await explainer.whenIdle();
    const line = JSON.parse(fs.readFileSync(path.join(dir, 'grok-explanations.jsonl'), 'utf8').trim()) as {
      action: string;
      explanation: string;
    };
    assert.equal(line.action, 'sent');
    assert.equal(line.explanation, SENTENCE);
  } finally {
    release?.(jsonResponse(explanationBody(SENTENCE)));
    await tickDone.catch(() => {});
    await explainer.whenIdle().catch(() => {});
    engine.state.close();
    env.DATA_DIR = previous;
  }
});

test('a vetoed order is explained and is not sent', { timeout: 5_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-explain-veto-'));
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-explain-veto-state-'));
  const previous = env.DATA_DIR;
  env.DATA_DIR = stateDir;
  const executed: OrderIntent[] = [];
  let calls = 0;
  let release: ((response: Response) => void) | null = null;
  const fetchImpl: typeof fetch = async (_url, init) => {
    calls += 1;
    const body = JSON.parse(String(init?.body)) as { tools?: unknown };
    if (calls === 1) {
      assert.deepEqual(body.tools, [{ type: 'web_search' }, { type: 'x_search' }]);
      return jsonResponse(probabilityBody(0.2, 0.9));
    }
    assert.equal(body.tools, undefined);
    return new Promise<Response>((resolve) => {
      release = resolve;
    });
  };
  const { estimator, explainer } = wire({ fetchImpl, dir, mode: 'veto' });
  const guard = new GrokGuard({
    estimator,
    enabled: true,
    mode: 'veto',
    vetoThreshold: 0.15,
    minConfidence: 0.6,
    weight: 0.3,
    dataDir: dir,
  });
  const engine = new TradingEngine(estimator, guard, Geoblock.open(), explainer);
  engine.scanner.marketsHot = async () => [market()];
  engine.scanner.hydrateBooks = async () => {};
  engine.strategies = [strategy([signal()])];
  engine.risk.evaluate = () => ({ allowed: true, reason: 'ok', adjustedSizeUsd: 5 });
  engine.executor.execute = async (intent) => {
    executed.push(intent);
    return fill(intent);
  };
  const tickDone = engine.tick();
  try {
    const winner = await Promise.race([
      tickDone.then(() => 'tick' as const),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 500)),
    ]);
    assert.equal(winner, 'tick');
    assert.equal(executed.length, 0);
    assert.equal(calls, 2);
    assert.ok(release);
    release(jsonResponse(explanationBody('Vetoed because Grok disagreed with the bet.')));
    await explainer.whenIdle();
    const line = JSON.parse(fs.readFileSync(path.join(dir, 'grok-explanations.jsonl'), 'utf8').trim()) as {
      action: string;
      explanation: string;
    };
    assert.equal(line.action, 'vetoed');
    assert.ok(line.explanation.length <= 280);
  } finally {
    release?.(jsonResponse(explanationBody('Vetoed because Grok disagreed with the bet.')));
    await tickDone.catch(() => {});
    await explainer.whenIdle().catch(() => {});
    engine.state.close();
    env.DATA_DIR = previous;
  }
});

function market(): Market {
  return {
    id: 'mkt-1',
    conditionId: 'cond-1',
    question: 'Will the report be published?',
    active: true,
    closed: false,
    tokens: [{ tokenId: 'tok-1', outcome: 'YES' }],
    yesPrice: 0.5,
    noPrice: 0.5,
    raw: { description: 'Resolves YES if the official record shows publication.' },
  };
}

function signal(): Signal {
  return {
    strategyId: 'arb',
    marketId: 'mkt-1',
    conditionId: 'cond-1',
    tokenId: 'tok-1',
    side: 'BUY',
    price: 0.5,
    sizeUsd: 5,
    sizeShares: 10,
    edge: 0.25,
    confidence: 1,
    reason: 'bot edge',
    orderType: 'GTC',
    preferMaker: true,
    createdAt: 1,
  };
}

function strategy(rows: Signal[]): BaseStrategy {
  return {
    id: 'arb',
    getConfig: () => ({ enabled: true }),
    getState: () => state(),
    evaluate: async () => rows,
  } as unknown as BaseStrategy;
}

function state(): StrategyState {
  return {
    strategyId: 'arb',
    capitalUsd: 100,
    allocatedUsd: 0,
    realizedPnl: 0,
    unrealizedPnl: 0,
    dailyPnl: 0,
    weeklyPnl: 0,
    dayKey: '2026-12-08',
    weekKey: '2026-W50',
    openOrders: 0,
    tradeCount: 0,
    winCount: 0,
    lossCount: 0,
    paused: false,
    sizeMultiplier: 1,
  };
}

function fill(intent: OrderIntent): Fill {
  return {
    id: 'fill-1',
    strategyId: intent.strategyId,
    marketId: intent.marketId,
    tokenId: intent.tokenId,
    side: intent.side,
    price: intent.price,
    size: intent.sizeShares,
    feeUsd: 0,
    dryRun: true,
    ts: 1,
  };
}
