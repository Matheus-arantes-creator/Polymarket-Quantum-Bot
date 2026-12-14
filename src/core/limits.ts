import type { OrderIntention, TickContext } from './strategy.js';

/** Corta intenções que estouram o teto do robô. Não promete resultado. */
export function applyRobotLimits(intentions: OrderIntention[], ctx: TickContext): OrderIntention[] {
  if (ctx.limits.killSwitch) return [];
  if (ctx.limits.stopWinUsd > 0 && ctx.realizedTodayUsd >= ctx.limits.stopWinUsd) return [];
  if (ctx.realizedTodayUsd <= -Math.abs(ctx.limits.stopLossUsd)) return [];

  const out: OrderIntention[] = [];
  let open = ctx.openOrders;
  for (const intent of intentions) {
    if (intent.side === 'BUY' && open >= ctx.limits.maxOpenPositions) continue;
    const sizeUsd = Math.min(intent.sizeUsd, ctx.limits.maxOrderUsd, ctx.limits.maxPositionUsd, ctx.capitalUsd);
    if (!(sizeUsd > 0) || !(intent.price > 0)) continue;
    const ratio = intent.sizeUsd > 0 ? sizeUsd / intent.sizeUsd : 0;
    out.push({
      ...intent,
      sizeUsd,
      sizeShares: intent.sizeShares * ratio,
    });
    if (intent.side === 'BUY') open += 1;
  }
  return out;
}

/** Modo sombra: o cálculo já aconteceu; nada é enviado. */
export function ordersToSend(intentions: OrderIntention[], ctx: TickContext): OrderIntention[] {
  const capped = applyRobotLimits(intentions, ctx);
  if (ctx.shadow) return [];
  return capped;
}
