import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { n } from '../utils/math.js';
import type { Market, OrderBook, BookLevel } from '../types/index.js';

const log = childLogger('scanner');

function parseMaybeJsonArray(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string') {
    try {
      const p = JSON.parse(v);
      if (Array.isArray(p)) return p.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

export class MarketScanner {
  private cache = new Map<string, Market>();
  private books = new Map<string, OrderBook>();
  private lastScan = 0;
  lastGammaMs = 0;
  lastBookMs = 0;

  constructor(
    private gammaHost = env.GAMMA_HOST,
    private clobHost = env.CLOB_HOST,
  ) {}

  getMarkets(): Market[] {
    return Array.from(this.cache.values());
  }

  getMarket(id: string): Market | undefined {
    return this.cache.get(id);
  }

  getBook(tokenId: string): OrderBook | undefined {
    return this.books.get(tokenId);
  }

  async scanActive(limit = 80): Promise<Market[]> {
    const t0 = Date.now();
    const url = `${this.gammaHost}/markets?limit=${limit}&active=true&closed=false&order=volume&ascending=false`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (e) {
      // Keep last cache when network is down (Railway cold starts / DNS blips)
      const cached = this.getMarkets();
      if (cached.length) {
        log.warn({ err: String(e), cached: cached.length }, 'Gamma fetch failed — using cache');
        return cached;
      }
      throw new Error(`Gamma markets network error: ${String(e)}`);
    }
    if (!res.ok) {
      throw new Error(`Gamma markets failed: ${res.status} ${res.statusText}`);
    }
    const data = (await res.json()) as unknown[];
    const markets: Market[] = [];

    for (const raw of data) {
      const m = raw as Record<string, unknown>;
      const outcomes = parseMaybeJsonArray(m.outcomes);
      const prices = parseMaybeJsonArray(m.outcomePrices).map((x) => n(x, 0));
      const tokenIds = parseMaybeJsonArray(m.clobTokenIds);
      if (tokenIds.length < 2) continue;

      const yesPrice = prices[0] ?? 0.5;
      const noPrice = prices[1] ?? Math.max(0, 1 - yesPrice);

      const market: Market = {
        id: String(m.id ?? m.conditionId ?? tokenIds[0]),
        conditionId: String(m.conditionId ?? ''),
        question: String(m.question ?? m.title ?? 'Unknown'),
        slug: m.slug ? String(m.slug) : undefined,
        endDate: m.endDate ? String(m.endDate) : undefined,
        volume: n(m.volume, 0),
        liquidity: n(m.liquidity, 0),
        active: Boolean(m.active ?? true),
        closed: Boolean(m.closed ?? false),
        category: m.category ? String(m.category) : undefined,
        tokens: [
          { tokenId: tokenIds[0], outcome: 'YES', price: yesPrice },
          { tokenId: tokenIds[1], outcome: 'NO', price: noPrice },
        ],
        yesPrice,
        noPrice,
        raw,
      };
      markets.push(market);
      this.cache.set(market.id, market);
      if (market.conditionId) this.cache.set(market.conditionId, market);
    }

    this.lastScan = Date.now();
    this.lastGammaMs = this.lastScan - t0;
    log.info({ count: markets.length, gammaMs: this.lastGammaMs }, 'Scanned markets');
    return markets;
  }

  async search(query: string): Promise<Market[]> {
    const url = `${this.gammaHost}/public-search?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Search failed: ${res.status}`);
    const data = (await res.json()) as { events?: Array<{ markets?: unknown[] }> };
    const markets: Market[] = [];
    for (const ev of data.events ?? []) {
      for (const raw of ev.markets ?? []) {
        // re-use scan parser via temporary structure
        const m = raw as Record<string, unknown>;
        const tokenIds = parseMaybeJsonArray(m.clobTokenIds);
        if (tokenIds.length < 2) continue;
        const prices = parseMaybeJsonArray(m.outcomePrices).map((x) => n(x, 0));
        const yesPrice = prices[0] ?? 0.5;
        const noPrice = prices[1] ?? Math.max(0, 1 - yesPrice);
        const market: Market = {
          id: String(m.id ?? m.conditionId ?? tokenIds[0]),
          conditionId: String(m.conditionId ?? ''),
          question: String(m.question ?? 'Unknown'),
          volume: n(m.volume, 0),
          liquidity: n(m.liquidity, 0),
          active: true,
          closed: false,
          tokens: [
            { tokenId: tokenIds[0], outcome: 'YES', price: yesPrice },
            { tokenId: tokenIds[1], outcome: 'NO', price: noPrice },
          ],
          yesPrice,
          noPrice,
        };
        markets.push(market);
        this.cache.set(market.id, market);
      }
    }
    return markets;
  }

  async fetchBook(tokenId: string): Promise<OrderBook> {
    const url = `${this.clobHost}/book?token_id=${encodeURIComponent(tokenId)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Book failed ${tokenId}: ${res.status}`);
    const data = (await res.json()) as {
      bids?: Array<{ price: string; size: string }>;
      asks?: Array<{ price: string; size: string }>;
      tick_size?: string;
      min_order_size?: string;
      last_trade_price?: string;
    };

    const toLevels = (arr?: Array<{ price: string; size: string }>): BookLevel[] =>
      (arr ?? [])
        .map((l) => ({ price: n(l.price), size: n(l.size) }))
        .filter((l) => l.price > 0 && l.size > 0)
        .sort((a, b) => b.price - a.price);

    const bids = toLevels(data.bids);
    const asks = toLevels(data.asks).sort((a, b) => a.price - b.price);

    const book: OrderBook = {
      tokenId,
      bids,
      asks,
      tickSize: n(data.tick_size, 0.01),
      minOrderSize: n(data.min_order_size, 1),
      lastTradePrice: data.last_trade_price ? n(data.last_trade_price) : undefined,
      ts: Date.now(),
    };
    this.books.set(tokenId, book);
    return book;
  }

  async fetchMid(tokenId: string): Promise<number | null> {
    const url = `${this.clobHost}/midpoint?token_id=${encodeURIComponent(tokenId)}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const data = (await res.json()) as { mid?: string };
    return data.mid ? n(data.mid) : null;
  }

  async hydrateBooks(markets: Market[], max = 20): Promise<void> {
    const t0 = Date.now();
    const slice = markets.slice(0, max);
    await Promise.all(
      slice.flatMap((m) =>
        m.tokens.map(async (t) => {
          try {
            await this.fetchBook(t.tokenId);
          } catch (e) {
            log.debug({ err: String(e), tokenId: t.tokenId }, 'book fetch failed');
          }
        }),
      ),
    );
    this.lastBookMs = Date.now() - t0;
  }

  /** Filter short-horizon crypto-ish markets for dump-hedge */
  cryptoShortMarkets(markets: Market[]): Market[] {
    const re =
      /btc|bitcoin|eth|ethereum|sol|crypto|up or down|5.?min|15.?min|1.?hour|hourly/i;
    return markets.filter((m) => re.test(m.question) || re.test(m.slug ?? ''));
  }

  bestBidAsk(tokenId: string): { bid: number; ask: number; mid: number } | null {
    const book = this.books.get(tokenId);
    if (!book || (!book.bids.length && !book.asks.length)) return null;
    const bid = book.bids[0]?.price ?? 0;
    const ask = book.asks[0]?.price ?? 1;
    const mid = bid > 0 && ask < 1 ? (bid + ask) / 2 : bid || ask;
    return { bid, ask, mid };
  }

  depthUsd(tokenId: string, side: 'BUY' | 'SELL', levels = 5): number {
    const book = this.books.get(tokenId);
    if (!book) return 0;
    const arr = side === 'BUY' ? book.asks : book.bids;
    return arr.slice(0, levels).reduce((s, l) => s + l.price * l.size, 0);
  }

  get lastScanAt(): number {
    return this.lastScan;
  }
}
