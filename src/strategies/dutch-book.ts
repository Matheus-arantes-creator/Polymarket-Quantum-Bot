import { z } from 'zod';
import { feePerShare } from '../core/fees.js';
import { emptyHooks, type OrderIntention, type Strategy, type TickContext } from '../core/strategy.js';
import type { MinPlan } from '../core/plan.js';

/**
 * Dutch Book: compra SIM e NÃO quando a soma dos asks, mais as taxas e um buffer, fica abaixo de 1.
 * Perna única: se a soma já não cabe, desfaz; senão segura e o stop fica com o Escudo no servidor.
 */

export const dutchBookConfigSchema = z.object({
  buffer: z.number().min(0).max(0.2).default(0.01),
  orderUsd: z.number().positive().max(100).default(5),
  unwindSum: z.number().min(0.5).max(1.2).default(1),
});

export type DutchBookConfig = z.infer<typeof dutchBookConfigSchema>;

export function unpairedLegAction(sum: number, unwindSum: number): 'unwind' | 'hold' {
  return sum >= unwindSum ? 'unwind' : 'hold';
}

export function createDutchBook(raw?: Partial<DutchBookConfig>): Strategy {
  const config = dutchBookConfigSchema.parse(raw ?? {});
  const hooks = emptyHooks();
  return {
    id: 'arbitrage',
    minPlan: '1d' as MinPlan,
    configSchema: dutchBookConfigSchema,
    defaultConfig: () => dutchBookConfigSchema.parse({}),
    describe: () => ({
      name: 'Dutch Book',
      summary: 'Compra SIM e NÃO quando a soma dos asks, taxas e buffer fica abaixo de 1.',
    }),
    onTick(ctx: TickContext): OrderIntention[] {
      const out: OrderIntention[] = [];
      for (const market of ctx.markets) {
        const yes = market.tokens.find((token) => token.outcome === 'YES');
        const no = market.tokens.find((token) => token.outcome === 'NO');
        if (!yes || !no) continue;
        const yesBook = ctx.books[yes.tokenId];
        const noBook = ctx.books[no.tokenId];
        const yesAsk = yesBook?.asks[0]?.price;
        const noAsk = noBook?.asks[0]?.price;
        if (yesAsk == null || noAsk == null || yesAsk <= 0 || noAsk <= 0) continue;

        const yesFee = feePerShare(yesAsk, market.feeSchedule);
        const noFee = feePerShare(noAsk, market.feeSchedule);
        const sum = yesAsk + noAsk + yesFee + noFee + config.buffer;

        const yesPos = ctx.positions.find((pos) => pos.tokenId === yes.tokenId && pos.shares > 0);
        const noPos = ctx.positions.find((pos) => pos.tokenId === no.tokenId && pos.shares > 0);
        const oneLeg = (yesPos && !noPos) || (noPos && !yesPos);
        if (oneLeg && unpairedLegAction(sum, config.unwindSum) === 'unwind') {
          const held = yesPos && !noPos ? yesPos : noPos;
          const book = ctx.books[held!.tokenId];
          const bid = book?.bids[0]?.price ?? 0;
          if (bid > 0) {
            out.push({
              strategyId: 'arbitrage',
              marketId: market.id,
              conditionId: market.conditionId,
              tokenId: held!.tokenId,
              outcome: held!.outcome,
              side: 'SELL',
              price: bid,
              sizeUsd: held!.shares * bid,
              sizeShares: held!.shares,
              orderType: 'FAK',
              preferMaker: false,
              reason: 'Perna única: soma não cabe, desfaz',
              reduceOnly: true,
            });
          }
          continue;
        }
        if (sum >= 1) continue;

        const half = config.orderUsd / 2;
        const yesShares = half / yesAsk;
        const noShares = half / noAsk;
        const shares = Math.min(yesShares, noShares);
        if (shares <= 0) continue;
        const reason = `Dutch Book soma ${sum.toFixed(4)} < 1`;
        out.push(leg(market.id, market.conditionId, yes.tokenId, 'YES', yesAsk, shares, reason));
        out.push(leg(market.id, market.conditionId, no.tokenId, 'NO', noAsk, shares, reason));
      }
      return out;
    },
    ...hooks,
  };
}

function leg(
  marketId: string,
  conditionId: string,
  tokenId: string,
  outcome: 'YES' | 'NO',
  price: number,
  shares: number,
  reason: string,
): OrderIntention {
  return {
    strategyId: 'arbitrage',
    marketId,
    conditionId,
    tokenId,
    outcome,
    side: 'BUY',
    price,
    sizeUsd: shares * price,
    sizeShares: shares,
    orderType: 'FOK',
    preferMaker: false,
    reason,
  };
}
