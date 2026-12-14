import test from 'node:test';
import assert from 'node:assert/strict';
import { feePerShare, feeUsd, readFeeSchedule } from '../src/core/fees.ts';
import { planAllows, robotsForPlan } from '../src/core/plan.ts';
import { applyRobotLimits, ordersToSend } from '../src/core/limits.ts';
import { PaperVenue } from '../src/core/paper-venue.ts';
import { settlePaperPosition, marketResolvedYes } from '../src/core/settlement.ts';
import { RejectionBurst } from '../src/core/rejection-burst.ts';
import { HeartbeatLoop } from '../src/core/heartbeat.ts';
import { hourlySlug, parseHourlySlug, parseShortSlug, shortSlug, upDownWindows, UpDownDiscovery, windowStartUtc } from '../src/core/updown.ts';
import { bookIsStale, inReduceOnlyWindow } from '../src/core/risk-rules.ts';
import { selectBuilderCode } from '../src/core/builder-fee.ts';
import { isShortHorizonMarket } from '../src/core/short-horizon.ts';
import { Geoblock } from '../src/core/geoblock.ts';
import type { RobotLimits, TickContext } from '../src/core/strategy.ts';

const ethSchedule = readFeeSchedule({ exponent: 1, rate: 0.01, takerOnly: true, rebateRate: 0.2 });

test('taxa por share em p=0,5 e p=0,9 com o cronograma e com o padrão 0,05', () => {
  assert.ok(ethSchedule);
  assert.equal(feePerShare(0.5, ethSchedule), 0.0025);
  assert.equal(Number(feePerShare(0.9, ethSchedule).toFixed(6)), 0.0009);
  assert.equal(feePerShare(0.5, null), 0.0125);
  assert.equal(Number(feePerShare(0.9, null).toFixed(6)), 0.0045);
  assert.equal(feeUsd({ shares: 100, price: 0.5, schedule: null, role: 'taker' }), 1.25);
  assert.equal(feeUsd({ shares: 100, price: 0.9, schedule: null, role: 'taker' }), 0.45);
  assert.equal(feeUsd({ shares: 100, price: 0.5, schedule: ethSchedule, role: 'maker' }), 0);
});

test('plano 1d libera 5 robôs e os planos longos liberam 10', () => {
  assert.deepEqual(robotsForPlan('1d'), [
    'arbitrage',
    'dump_hedge',
    'market_making',
    'convergence',
    'whale_copy',
  ]);
  for (const plan of ['7d', '30d', '90d'] as const) {
    assert.equal(robotsForPlan(plan).length, 10);
    assert.equal(planAllows(plan, 'crypto_short'), true);
  }
  assert.equal(planAllows('1d', 'crypto_short'), false);
  assert.equal(planAllows(null, 'arbitrage'), false);
});

test('limites cortam ordem e o modo sombra não envia', () => {
  const limits: RobotLimits = {
    stopWinUsd: 50,
    stopLossUsd: 10,
    maxPositionUsd: 8,
    maxOrderUsd: 4,
    maxOpenPositions: 1,
    killSwitch: false,
  };
  const ctx: TickContext = {
    now: 1,
    mode: 'paper',
    tenantId: 'a',
    markets: [],
    books: {},
    positions: [],
    openOrders: 0,
    capitalUsd: 100,
    realizedTodayUsd: 0,
    limits,
    shadow: false,
  };
  const intention = {
    strategyId: 'arbitrage',
    marketId: 'm',
    conditionId: 'c',
    tokenId: 't',
    outcome: 'YES' as const,
    side: 'BUY' as const,
    price: 0.4,
    sizeUsd: 20,
    sizeShares: 50,
    orderType: 'FOK' as const,
    preferMaker: false,
    reason: 'teste',
  };
  const sent = ordersToSend([intention, { ...intention, tokenId: 't2' }], ctx);
  assert.equal(sent.length, 1);
  assert.equal(sent[0]?.sizeUsd, 4);
  assert.equal(ordersToSend([intention], { ...ctx, shadow: true }).length, 0);
  assert.equal(ordersToSend([intention], { ...ctx, limits: { ...limits, killSwitch: true } }).length, 0);
});

test('maker que só toca o preço não executa; volume através da fila executa a fração', () => {
  const venue = new PaperVenue();
  const book = {
    bids: [{ price: 0.39, size: 100 }],
    asks: [{ price: 0.45, size: 100 }],
  };
  const order = {
    id: 'o1',
    marketId: 'm',
    tokenId: 'yes',
    side: 'BUY' as const,
    price: 0.4,
    remaining: 30,
    queueAhead: 50,
    preferMaker: true,
    strategyId: 'market_making',
    placedAt: 1_000,
  };
  assert.equal(venue.submit({ order, book, schedule: ethSchedule }), null);
  const touch = venue.onTrade('yes', { price: 0.4, size: 80, ts: 1_100 }, book, ethSchedule);
  assert.equal(touch.length, 0);
  const partial = venue.onTrade('yes', { price: 0.39, size: 40, ts: 1_200 }, book, ethSchedule);
  assert.equal(partial.length, 0);
  const through = venue.onTrade('yes', { price: 0.39, size: 20, ts: 1_300 }, book, ethSchedule);
  assert.equal(through.length, 1);
  assert.equal(through[0]?.size, 10);
  assert.equal(through[0]?.exitPrice, 0.39);
  assert.notEqual(through[0]?.exitPrice, order.price);
});

test('cancel, cancelAll e saída no bid', () => {
  const venue = new PaperVenue();
  const book = { bids: [{ price: 0.42, size: 10 }], asks: [{ price: 0.5, size: 10 }] };
  venue.submit({
    order: {
      id: 'a',
      marketId: 'm1',
      tokenId: 't',
      side: 'BUY',
      price: 0.4,
      remaining: 5,
      queueAhead: 1,
      preferMaker: true,
      strategyId: 'arbitrage',
      placedAt: 1,
    },
    book,
    schedule: null,
  });
  venue.submit({
    order: {
      id: 'b',
      marketId: 'm2',
      tokenId: 't2',
      side: 'BUY',
      price: 0.3,
      remaining: 5,
      queueAhead: 1,
      preferMaker: true,
      strategyId: 'arbitrage',
      placedAt: 1,
    },
    book,
    schedule: null,
  });
  assert.equal(venue.cancel('a'), true);
  assert.deepEqual(venue.cancelAll('m2'), ['b']);
  const exit = venue.exitPosition({
    id: 'x',
    marketId: 'm1',
    tokenId: 't',
    strategyId: 'arbitrage',
    shares: 4,
    book,
    schedule: null,
    now: 5,
  });
  assert.equal(exit?.price, 0.42);
  assert.equal(exit?.size, 4);
  const noBid = venue.exitPosition({
    id: 'y',
    marketId: 'm1',
    tokenId: 't',
    strategyId: 'arbitrage',
    shares: 4,
    book: { bids: [{ price: 0, size: 1 }], asks: [] },
    schedule: null,
    now: 6,
  });
  assert.equal(noBid, null);
});

test('liquidação paper em 1 e em 0', () => {
  const yes = { outcome: 'YES' as const, shares: 10, avgPrice: 0.4 };
  assert.equal(settlePaperPosition({ ...yes, yesWins: true }).realizedPnlUsd, 6);
  assert.equal(settlePaperPosition({ ...yes, yesWins: false }).realizedPnlUsd, -4);
  assert.equal(settlePaperPosition({ outcome: 'NO', shares: 10, avgPrice: 0.4, yesWins: false }).realizedPnlUsd, 6);
  assert.equal(marketResolvedYes({ closed: true, yesPrice: 1 }), true);
  assert.equal(marketResolvedYes({ umaResolutionStatus: 'resolved_no' }), false);
  assert.equal(marketResolvedYes({ closed: false, yesPrice: 0.5 }), null);
});

test('heartbeat com mock', async () => {
  const seen: string[] = [];
  const loop = new HeartbeatLoop(async (id) => {
    seen.push(id);
    return id === '' ? 'hb-1' : 'hb-2';
  });
  assert.equal(await loop.pulse(), 'hb-1');
  assert.equal(await loop.pulse(), 'hb-2');
  assert.deepEqual(seen, ['', 'hb-1']);
});

test('parser de slug curto e de slug horário', () => {
  const start = windowStartUtc(Date.parse('2026-12-14T18:00:30Z'), 5);
  assert.equal(start, Math.floor(Date.parse('2026-12-14T18:00:00Z') / 1000));
  assert.equal(shortSlug('btc', 5, start), `btc-updown-5m-${start}`);
  const parsed = parseShortSlug(`eth-updown-15m-${start}`);
  assert.equal(parsed?.asset, 'eth');
  assert.equal(parsed?.minutes, 15);
  const hourly = hourlySlug('btc', Date.parse('2026-12-14T18:30:00Z'));
  assert.equal(hourly, 'bitcoin-up-or-down-december-14-2026-1pm-et');
  assert.equal(parseHourlySlug(hourly)?.minutes, 60);
  const windows = upDownWindows('sol', 15, Date.parse('2026-12-14T18:00:30Z'));
  assert.equal(windows[0]?.which, 'current');
  assert.match(windows[0]?.slug ?? '', /^sol-updown-15m-/);
  assert.notEqual(windows[0]?.slug, windows[1]?.slug);
});

test('descoberta usa cache de 15 s', async () => {
  let calls = 0;
  const discovery = new UpDownDiscovery(async () => {
    calls += 1;
    return {
      ok: true,
      json: async () => [{ slug: 'btc-updown-5m-1', id: '1', question: 'Bitcoin Up or Down' }],
    };
  });
  const now = 1_000_000;
  const first = await discovery.lookup('btc-updown-5m-1', now);
  const second = await discovery.lookup('btc-updown-5m-1', now + 10_000);
  assert.equal(first?.id, '1');
  assert.equal(second?.id, '1');
  assert.equal(calls, 1);
  await discovery.lookup('btc-updown-5m-1', now + 16_000);
  assert.equal(calls, 2);
});

test('rajada de rejeição permanece depois de um restart do objeto', () => {
  const disk = { count: 0, windowStart: 0, tripped: false };
  const first = new RejectionBurst(
    () => disk,
    (state) => {
      disk.count = state.count;
      disk.windowStart = state.windowStart;
      disk.tripped = state.tripped;
    },
    20,
    60_000,
  );
  for (let i = 0; i < 20; i += 1) first.record(10_000 + i);
  assert.equal(disk.tripped, true);
  const restarted = new RejectionBurst(
    () => ({ ...disk }),
    (state) => {
      disk.count = state.count;
      disk.windowStart = state.windowStart;
      disk.tripped = state.tripped;
    },
    20,
    60_000,
  );
  const again = restarted.record(20_000);
  assert.equal(again.tripped, true);
  assert.equal(again.count, 20);
});

test('book velho e reduce-only', () => {
  assert.equal(bookIsStale({ ts: 1_000 }, 5_000, 3_000), true);
  assert.equal(bookIsStale({ ts: 4_000 }, 5_000, 3_000), false);
  assert.equal(bookIsStale(undefined, 5_000, 3_000), true);
  assert.equal(inReduceOnlyWindow(90_000, 100_000, 30_000), true);
  assert.equal(inReduceOnlyWindow(1_000, 100_000, 30_000), false);
});

test('paper não bloqueia no geoblock e guarda o motivo', async () => {
  const lines: string[] = [];
  const gate = new Geoblock({
    blockedCountries: ['BR'],
    tradingMode: 'paper',
    fetchImpl: async () =>
      new Response(JSON.stringify({ blocked: true, country: 'BR', region: 'SP', ip: '203.0.113.9' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    log: (_fields, message) => lines.push(message),
  });
  await gate.refresh();
  assert.equal(gate.allowsNewOrders(), true);
  assert.match(gate.reason(), /BR/);
  assert.equal(gate.reason().includes('203.0.113.9'), false);
  assert.equal(lines.some((line) => line.includes('paper')), true);
});

test('ordem pública leva o code público e a de assinante leva o hospedado', () => {
  const codes = { publicCode: 'code-publico', hostedCode: 'code-hospedado' };
  assert.equal(selectBuilderCode('public', codes).code, 'code-publico');
  assert.equal(selectBuilderCode('public', codes).takerBps, 50);
  assert.equal(selectBuilderCode('hosted', codes).code, 'code-hospedado');
  assert.equal(selectBuilderCode('hosted', codes).takerBps, 0);
});

test('grok não decide mercado de 5, 15 ou 60 min', () => {
  assert.equal(isShortHorizonMarket({ slug: 'btc-updown-5m-1700000000' }), true);
  assert.equal(isShortHorizonMarket({ slug: 'eth-updown-15m-1700000000' }), true);
  assert.equal(isShortHorizonMarket({ slug: 'bitcoin-up-or-down-december-14-2026-1pm-et' }), true);
  assert.equal(isShortHorizonMarket({ slug: 'will-brazil-win-the-world-cup' }), false);
});
