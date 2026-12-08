import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { env } from '../src/config/env.ts';
import { TradingEngine } from '../src/core/engine.ts';
import {
  GEOBLOCK_REFRESH_MS,
  GEOBLOCK_URL,
  Geoblock,
} from '../src/core/geoblock.ts';
import {
  DEFAULT_BLOCKED_COUNTRIES,
  DEFAULT_BLOCKED_JURISDICTIONS,
} from '../src/core/geoblock-countries.ts';
import type { BaseStrategy } from '../src/strategies/base.ts';
import type { OrderIntent, Signal } from '../src/types/index.ts';

const IP = '203.0.113.42';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function payload(extra: Record<string, unknown>): unknown {
  return { ip: IP, ...extra };
}

test('default list keeps API restrictions and drops frontend-only close jurisdictions', () => {
  const codes = new Set<string>(DEFAULT_BLOCKED_JURISDICTIONS);
  for (const code of ['BR', 'US', 'IR', 'CU', 'KP', 'CA-ON', 'UA-43', 'SK', 'SI']) {
    assert.equal(codes.has(code), true, code);
  }
  for (const code of ['IE', 'JP', 'MT', 'NL', 'KR', 'PT', 'CA', 'UA']) {
    assert.equal(codes.has(code), false, code);
  }
  assert.equal(env.BLOCKED_COUNTRIES, DEFAULT_BLOCKED_COUNTRIES);
});

test('IE is not close-only on the default list, SK is', async () => {
  const ireland = new Geoblock({
    blockedCountries: DEFAULT_BLOCKED_JURISDICTIONS,
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'IE', region: 'D' })),
    log: () => {},
  });
  await ireland.refresh();
  assert.equal(ireland.allowsNewOrders(), true);

  const slovakia = new Geoblock({
    blockedCountries: DEFAULT_BLOCKED_JURISDICTIONS,
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'SK', region: '' })),
    log: () => {},
  });
  await slovakia.refresh();
  assert.equal(slovakia.allowsNewOrders(), false);
  assert.match(slovakia.reason(), /SK/);
});

test('blocked flag, listed country, and listed region block new orders without logging the IP', async () => {
  const lines: Array<Record<string, unknown>> = [];
  const seen: Array<{ url: string; method: string }> = [];
  const fetchImpl: typeof fetch = async (url, init) => {
    seen.push({ url: String(url), method: init?.method ?? 'GET' });
    return jsonResponse(payload({ blocked: true, country: 'US', region: 'NY' }));
  };
  const gate = new Geoblock({
    blockedCountries: ['BR', 'US', 'CA-ON', 'UA-43'],
    fetchImpl,
    log: (fields) => lines.push(fields),
  });
  await gate.refresh();
  assert.equal(gate.allowsNewOrders(), false);
  assert.match(gate.reason(), /blocked=true/);
  assert.match(gate.reason(), /US/);
  assert.equal(gate.reason().includes(IP), false);
  assert.equal(JSON.stringify(lines).includes(IP), false);
  assert.equal(lines.some((row) => 'ip' in row), false);
  assert.deepEqual(seen, [{ url: GEOBLOCK_URL, method: 'GET' }]);

  const br = new Geoblock({
    blockedCountries: ['BR'],
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'br', region: 'SP' })),
    log: (fields) => lines.push(fields),
  });
  await br.refresh();
  assert.equal(br.allowsNewOrders(), false);
  assert.match(br.reason(), /BR/);
  assert.equal(br.reason().includes(IP), false);

  const ontario = new Geoblock({
    blockedCountries: ['CA-ON', 'UA-43'],
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'CA', region: 'ON' })),
    log: (fields) => lines.push(fields),
  });
  await ontario.refresh();
  assert.equal(ontario.allowsNewOrders(), false);
  assert.match(ontario.reason(), /CA-ON/);

  const crimea = new Geoblock({
    blockedCountries: ['UA-43'],
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'UA', region: '43' })),
    log: () => {},
  });
  await crimea.refresh();
  assert.equal(crimea.allowsNewOrders(), false);

  const manitoba = new Geoblock({
    blockedCountries: ['CA-ON'],
    fetchImpl: async () => jsonResponse(payload({ blocked: false, country: 'CA', region: 'MB' })),
    log: () => {},
  });
  await manitoba.refresh();
  assert.equal(manitoba.allowsNewOrders(), true);
  assert.equal(manitoba.reason().includes(IP), false);
});

test('a failed geoblock check blocks new orders and a later failure closes an open gate', async () => {
  let mode: 'ok' | 'throw' | 'http' = 'throw';
  const fetchImpl: typeof fetch = async () => {
    if (mode === 'throw') throw new Error(`dial ${IP}`);
    if (mode === 'http') return jsonResponse({ error: IP }, 500);
    return jsonResponse(payload({ blocked: false, country: 'PT', region: '11' }));
  };
  const lines: string[] = [];
  const gate = new Geoblock({
    blockedCountries: ['BR'],
    fetchImpl,
    log: (fields, message) => lines.push(`${message} ${JSON.stringify(fields)}`),
  });
  assert.equal(gate.allowsNewOrders(), false);
  await gate.refresh();
  assert.equal(gate.allowsNewOrders(), false);
  assert.equal(gate.reason(), 'consulta geoblock falhou');
  assert.equal(lines.join('\n').includes(IP), false);

  mode = 'ok';
  await gate.refresh();
  assert.equal(gate.allowsNewOrders(), true);

  mode = 'http';
  await gate.refresh();
  assert.equal(gate.allowsNewOrders(), false);
  assert.equal(lines.join('\n').includes(IP), false);
});

test('refresh runs at startup and again after 6 hours', async () => {
  mock.timers.enable({ apis: ['setInterval'] });
  let calls = 0;
  const fetchImpl: typeof fetch = async () => {
    calls += 1;
    return jsonResponse(payload({ blocked: false, country: 'PT', region: '11' }));
  };
  const gate = new Geoblock({
    blockedCountries: ['BR'],
    fetchImpl,
    log: () => {},
  });
  try {
    gate.start();
    await gate.whenReady();
    assert.equal(calls, 1);
    assert.equal(gate.allowsNewOrders(), true);
    mock.timers.tick(GEOBLOCK_REFRESH_MS);
    await gate.whenReady();
    assert.equal(calls, 2);
    gate.stop();
    mock.timers.tick(GEOBLOCK_REFRESH_MS);
    await gate.whenReady();
    assert.equal(calls, 2);
  } finally {
    gate.stop();
    mock.timers.reset();
  }
});

test('close-only geoblock skips new orders and caps a sell to the open position', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'geoblock-engine-'));
  const previous = env.DATA_DIR;
  env.DATA_DIR = dir;
  const gate = new Geoblock({
    blockedCountries: ['BR'],
    fetchImpl: async () => jsonResponse(payload({ blocked: true, country: 'BR', region: 'SP' })),
    log: (fields) => {
      assert.equal(JSON.stringify(fields).includes(IP), false);
    },
  });
  await gate.refresh();
  const engine = new TradingEngine(undefined, undefined, gate);
  const executed: OrderIntent[] = [];
  const buy = order('tok-buy', 'BUY', 10);
  const sell = order('tok-sell', 'SELL', 10);
  const flat = order('tok-flat', 'SELL', 8);
  try {
    engine.state.upsertPosition({
      strategyId: 'arb',
      marketId: 'mkt-1',
      conditionId: 'cond-1',
      tokenId: 'tok-sell',
      outcome: 'YES',
      shares: 3,
      avgPrice: 0.4,
      realizedPnl: 0,
      updatedAt: 1,
    });
    engine.scanner.marketsHot = async () => [];
    engine.scanner.hydrateBooks = async () => {};
    engine.strategies = [
      {
        id: 'arb',
        getConfig: () => ({ enabled: true }),
        getState: () => ({ strategyId: 'arb' }),
        evaluate: async () => [buy, sell, flat],
      } as unknown as BaseStrategy,
    ];
    engine.risk.evaluate = (signal) => ({
      allowed: true,
      reason: 'ok',
      adjustedSizeUsd: signal.sizeUsd,
    });
    engine.executor.execute = async (intent) => {
      executed.push(structuredClone(intent));
      return null;
    };
    await engine.tick();
    assert.equal(executed.length, 1);
    assert.equal(executed[0].tokenId, 'tok-sell');
    assert.equal(executed[0].side, 'SELL');
    assert.equal(executed[0].sizeShares, 3);
    assert.equal(executed[0].sizeUsd, 1.5);
  } finally {
    engine.state.close();
    env.DATA_DIR = previous;
  }
});

function order(tokenId: string, side: 'BUY' | 'SELL', sizeShares: number): Signal {
  return {
    strategyId: 'arb',
    marketId: 'mkt-1',
    conditionId: 'cond-1',
    tokenId,
    side,
    price: 0.5,
    sizeUsd: sizeShares * 0.5,
    sizeShares,
    edge: 0.2,
    confidence: 1,
    reason: 'test',
    orderType: 'GTC',
    preferMaker: false,
    createdAt: 1,
  };
}
