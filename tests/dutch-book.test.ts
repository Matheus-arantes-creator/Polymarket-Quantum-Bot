import test from 'node:test';
import assert from 'node:assert/strict';
import { createDutchBook, unpairedLegAction } from '../src/strategies/dutch-book.ts';
import { readFeeSchedule } from '../src/core/fees.ts';
import type { TickContext } from '../src/core/strategy.ts';

function ctx(over: Partial<TickContext> = {}): TickContext {
  const schedule = readFeeSchedule({ exponent: 1, rate: 0.01, takerOnly: true, rebateRate: 0.2 });
  return {
    now: 1,
    mode: 'paper',
    tenantId: 't',
    markets: [
      {
        id: 'm',
        conditionId: 'c',
        question: 'Teste',
        tokens: [
          { tokenId: 'yes', outcome: 'YES' },
          { tokenId: 'no', outcome: 'NO' },
        ],
        feeSchedule: schedule,
      },
    ],
    books: {
      yes: { tokenId: 'yes', bids: [{ price: 0.4, size: 20 }], asks: [{ price: 0.45, size: 20 }], ts: 1 },
      no: { tokenId: 'no', bids: [{ price: 0.4, size: 20 }], asks: [{ price: 0.45, size: 20 }], ts: 1 },
    },
    positions: [],
    openOrders: 0,
    capitalUsd: 100,
    realizedTodayUsd: 0,
    limits: {
      stopWinUsd: 100,
      stopLossUsd: 20,
      maxPositionUsd: 25,
      maxOrderUsd: 25,
      maxOpenPositions: 4,
      killSwitch: false,
    },
    shadow: false,
    ...over,
  };
}

test('dutch book compra os dois lados quando a soma com taxa e buffer fica abaixo de 1', () => {
  const robot = createDutchBook({ buffer: 0.01, orderUsd: 10, unwindSum: 1 });
  const orders = robot.onTick(ctx()) as import('../src/core/strategy.ts').OrderIntention[];
  assert.equal(orders.length, 2);
  assert.equal(orders[0]?.outcome, 'YES');
  assert.equal(orders[1]?.outcome, 'NO');
});

test('dutch book fica quieto quando a soma não cabe', () => {
  const robot = createDutchBook({ buffer: 0.05, orderUsd: 10, unwindSum: 1 });
  const base = ctx();
  base.books.yes = { tokenId: 'yes', bids: [], asks: [{ price: 0.6, size: 10 }], ts: 1 };
  base.books.no = { tokenId: 'no', bids: [], asks: [{ price: 0.45, size: 10 }], ts: 1 };
  const orders = robot.onTick(base) as unknown[];
  assert.equal(orders.length, 0);
});

test('perna única desfaz quando a soma passa do stop', () => {
  assert.equal(unpairedLegAction(1.02, 1), 'unwind');
  assert.equal(unpairedLegAction(0.9, 1), 'hold');
  const robot = createDutchBook({ buffer: 0.01, orderUsd: 10, unwindSum: 0.5 });
  const base = ctx({
    positions: [
      {
        strategyId: 'arbitrage',
        marketId: 'm',
        conditionId: 'c',
        tokenId: 'yes',
        outcome: 'YES',
        shares: 3,
        avgPrice: 0.45,
      },
    ],
  });
  const orders = robot.onTick(base) as import('../src/core/strategy.ts').OrderIntention[];
  assert.equal(orders.length, 1);
  assert.equal(orders[0]?.side, 'SELL');
  assert.equal(orders[0]?.reduceOnly, true);
});
