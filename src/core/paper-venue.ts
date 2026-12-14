import { feeUsd, type FeeSchedule } from './fees.js';
import { exitPriceFor } from './risk-rules.js';

/**
 * Livro paper.
 * Ordem maker só executa se um negócio passar do preço (tocar o preço não basta).
 * A fila consome o volume que passou depois da ordem entrar, e só o que sobra preenche a nossa.
 * O fill guarda exitPrice: o preço em que daria para sair, não o preço desejado.
 */

export interface Level {
  price: number;
  size: number;
}

export interface BookSnap {
  bids: Level[];
  asks: Level[];
}

export interface PaperOrder {
  id: string;
  marketId: string;
  tokenId: string;
  side: 'BUY' | 'SELL';
  price: number;
  remaining: number;
  queueAhead: number;
  preferMaker: boolean;
  strategyId: string;
  placedAt: number;
}

export interface PaperTrade {
  price: number;
  size: number;
  ts: number;
}

export interface PaperFill {
  orderId: string;
  strategyId: string;
  marketId: string;
  tokenId: string;
  side: 'BUY' | 'SELL';
  price: number;
  exitPrice: number;
  size: number;
  feeUsd: number;
  maker: boolean;
}

export class PaperVenue {
  private readonly orders = new Map<string, PaperOrder>();

  submit(input: {
    order: PaperOrder;
    book: BookSnap;
    schedule: FeeSchedule | null;
    fallbackRate?: number;
  }): PaperFill | null {
    const crossing = crosses(input.order, input.book);
    if (input.order.preferMaker && !crossing) {
      this.orders.set(input.order.id, { ...input.order });
      return null;
    }
    return this.take(input.order, input.book, input.schedule, input.fallbackRate);
  }

  /** Negócio impresso no token. Tocar o nosso preço não preenche. */
  onTrade(tokenId: string, trade: PaperTrade, book: BookSnap, schedule: FeeSchedule | null): PaperFill[] {
    const fills: PaperFill[] = [];
    for (const order of this.orders.values()) {
      if (order.tokenId !== tokenId || order.remaining <= 0) continue;
      if (trade.ts < order.placedAt) continue;
      const through =
        order.side === 'BUY' ? trade.price < order.price - 1e-12 : trade.price > order.price + 1e-12;
      if (!through) continue;
      let volume = trade.size;
      const eaten = Math.min(order.queueAhead, volume);
      order.queueAhead -= eaten;
      volume -= eaten;
      if (volume <= 0) continue;
      const size = Math.min(order.remaining, volume);
      order.remaining -= size;
      const exitPrice = exitPriceFor(order.side, top(book.bids), top(book.asks)) ?? trade.price;
      fills.push({
        orderId: order.id,
        strategyId: order.strategyId,
        marketId: order.marketId,
        tokenId: order.tokenId,
        side: order.side,
        price: trade.price,
        exitPrice,
        size,
        feeUsd: feeUsd({
          shares: size,
          price: trade.price,
          schedule,
          role: 'maker',
        }),
        maker: true,
      });
      if (order.remaining <= 1e-9) this.orders.delete(order.id);
    }
    return fills;
  }

  cancel(orderId: string): boolean {
    return this.orders.delete(orderId);
  }

  cancelAll(marketId?: string): string[] {
    const removed: string[] = [];
    for (const [id, order] of this.orders) {
      if (marketId && order.marketId !== marketId) continue;
      this.orders.delete(id);
      removed.push(id);
    }
    return removed;
  }

  /**
   * Sai da posição paper no bid (compra vira venda a mercado).
   * Bid 0 ou ausente não vende.
   */
  exitPosition(input: {
    id: string;
    marketId: string;
    tokenId: string;
    strategyId: string;
    shares: number;
    book: BookSnap;
    schedule: FeeSchedule | null;
    now: number;
  }): PaperFill | null {
    const bid = top(input.book.bids);
    if (bid == null || bid <= 0 || input.shares <= 0) return null;
    const order: PaperOrder = {
      id: input.id,
      marketId: input.marketId,
      tokenId: input.tokenId,
      side: 'SELL',
      price: bid,
      remaining: input.shares,
      queueAhead: 0,
      preferMaker: false,
      strategyId: input.strategyId,
      placedAt: input.now,
    };
    return this.take(order, input.book, input.schedule);
  }

  openIds(): string[] {
    return [...this.orders.keys()];
  }

  private take(
    order: PaperOrder,
    book: BookSnap,
    schedule: FeeSchedule | null,
    fallbackRate?: number,
  ): PaperFill | null {
    const level = order.side === 'BUY' ? book.asks[0] : book.bids[0];
    if (!level || level.price <= 0 || level.size <= 0) return null;
    const size = Math.min(order.remaining, level.size);
    if (size <= 0) return null;
    const bid = top(book.bids);
    const ask = top(book.asks);
    const exitPrice = exitPriceFor(order.side, bid, ask);
    if (exitPrice == null) return null;
    return {
      orderId: order.id,
      strategyId: order.strategyId,
      marketId: order.marketId,
      tokenId: order.tokenId,
      side: order.side,
      price: level.price,
      exitPrice,
      size,
      feeUsd: feeUsd({
        shares: size,
        price: level.price,
        schedule,
        role: order.preferMaker ? 'maker' : 'taker',
        fallbackRate,
      }),
      maker: order.preferMaker,
    };
  }
}

function top(levels: Level[]): number | null {
  const price = levels[0]?.price;
  return price != null && price > 0 ? price : null;
}

function crosses(order: PaperOrder, book: BookSnap): boolean {
  if (order.side === 'BUY') {
    const ask = top(book.asks);
    return ask != null && order.price > ask;
  }
  const bid = top(book.bids);
  return bid != null && order.price < bid;
}
