import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { n } from '../utils/math.js';
import type { Market, OrderBook, BookLevel } from '../types/index.js';
import { BookWebSocket } from './book-ws.js';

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

/**
 * Gamma discovery (slow cache) + CLOB books via WebSocket (hot) with REST fallback.
 */
export class MarketScanner {
  private cache = new Map<string, Market>();
  private books = new Map<string, OrderBook>();
  private lastScan = 0;
  private orderedIds: string[] = [];
  lastGammaMs = 0;
  lastBookMs = 0;
  lastWsAgeMs = 0;
  bookSource: 'ws' | 'rest' | 'mixed' = 'rest';
  readonly bookWs = new BookWebSocket();
  onBookKick: (() => void) | null = null;
  private lastKickAt = 0;

  constructor(
    private gammaHost = env.GAMMA_HOST,
    private clobHost = env.CLOB_HOST,
  ) {
    this.bookWs.setHandler((tokenId, book) => {
      // merge: if WS sends thin top-of-book, keep deeper levels if fresher full book < 2s
      const prev = this.books.get(tokenId);
      if (prev && Date.now() - prev.ts < 2000 && prev.bids.length > book.bids.length) {
        const merged: OrderBook = {
          ...prev,
          bids: book.bids.length ? book.bids : prev.bids,
          asks: book.asks.length ? book.asks : prev.asks,
          lastTradePrice: book.lastTradePrice ?? prev.lastTradePrice,
          ts: Date.now(),
        };
        this.books.set(tokenId, merged);
      } else {
        this.books.set(tokenId, book);
      }
      this.bookSource = this.bookWs.connected ? 'ws' : 'rest';
      this.patchMarketPrices(tokenId, book);
      // Debounce kicks ~5ms so bursty WS doesn't stampede
      const now = Date.now();
      if (now - this.lastKickAt >= 5) {
        this.lastKickAt = now;
        this.onBookKick?.();
      }
    });
  }

  startWs(): void {
    this.bookWs.start();
  }

  stopWs(): void {
    this.bookWs.stop();
  }

  getMarkets(): Market[] {
    // unique by id preserving volume order
    const seen = new Set<string>();
    const out: Market[] = [];
    for (const id of this.orderedIds) {
      const m = this.cache.get(id);
      if (m && !seen.has(m.id)) {
        seen.add(m.id);
        out.push(m);
      }
    }
    if (!out.length) {
      for (const m of Array.from(this.cache.values())) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          out.push(m);
        }
      }
    }
    return out;
  }

  getMarket(id: string): Market | undefined {
    return this.cache.get(id);
  }

  getBook(tokenId: string): OrderBook | undefined {
    return this.books.get(tokenId);
  }

  /** Hot path: return cached markets; refresh Gamma only if stale. */
  async marketsHot(limit = 60): Promise<Market[]> {
    const ttl = env.GAMMA_REFRESH_MS;
    if (!this.lastScan || Date.now() - this.lastScan > ttl || this.orderedIds.length === 0) {
      return this.scanActive(limit);
    }
    return this.getMarkets().slice(0, limit);
  }

  async scanActive(limit = 80): Promise<Market[]> {
    const t0 = performance.now();
    const url = `${this.gammaHost}/markets?limit=${limit}&active=true&closed=false&order=volume&ascending=false`;
    let res: Response;
    try {
      res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(12_000),
      });
    } catch (e) {
      const cached = this.getMarkets();
      if (cached.length) {
        log.warn({ err: String(e), cached: cached.length }, 'Gamma fetch failed — using cache');
        return cached;
      }
      throw new Error(`Gamma markets network error: ${String(e)}`);
    }
    if (!res.ok) throw new Error(`Gamma markets failed: ${res.status} ${res.statusText}`);
    const data = (await res.json()) as unknown[];
    const markets: Market[] = [];
    const ids: string[] = [];
    const assetIds: string[] = [];

    for (const raw of data) {
      const m = raw as Record<string, unknown>;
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
      ids.push(market.id);
      assetIds.push(tokenIds[0], tokenIds[1]);
      this.cache.set(market.id, market);
      if (market.conditionId) this.cache.set(market.conditionId, market);
    }

    this.orderedIds = ids;
    this.lastScan = Date.now();
    this.lastGammaMs = performance.now() - t0;
    // WS subscribe hot assets (top markets)
    this.bookWs.subscribe(assetIds.slice(0, env.WS_MAX_ASSETS));
    log.info({ count: markets.length, gammaMs: this.lastGammaMs.toFixed(1) }, 'Scanned markets');
    return markets;
  }

  async fetchBook(tokenId: string): Promise<OrderBook> {
    const url = `${this.clobHost}/book?token_id=${encodeURIComponent(tokenId)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) throw new Error(`Book failed ${tokenId}: ${res.status}`);
    const data = (await res.json()) as {
      bids?: Array<{ price: string; size: string }>;
      asks?: Array<{ price: string; size: string }>;
      tick_size?: string;
      min_order_size?: string;
      last_trade_price?: string;
      neg_risk?: boolean;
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
      negRisk: Boolean(data.neg_risk),
      ts: Date.now(),
    };
    this.books.set(tokenId, book);
    this.patchMarketPrices(tokenId, book);
    return book;
  }

  /**
   * REST hydrate only for tokens without fresh WS book.
   * When WS is healthy, this is nearly free (skip).
   */
  async hydrateBooks(markets: Market[], max = 24): Promise<void> {
    const t0 = performance.now();
    const freshMs = env.BOOK_FRESH_MS;
    const tokens: string[] = [];
    for (const m of markets.slice(0, max)) {
      for (const t of m.tokens) {
        const b = this.books.get(t.tokenId);
        if (!b || Date.now() - b.ts > freshMs) tokens.push(t.tokenId);
      }
    }
    if (!tokens.length) {
      this.lastBookMs = performance.now() - t0;
      this.bookWs.tickAge();
      this.lastWsAgeMs = this.bookWs.lastMsgAgeMs;
      return;
    }
    // limit concurrency burst
    const chunk = tokens.slice(0, env.REST_BOOK_CONCURRENCY);
    await Promise.all(
      chunk.map(async (tokenId) => {
        try {
          await this.fetchBook(tokenId);
        } catch (e) {
          log.debug({ err: String(e), tokenId }, 'book fetch failed');
        }
      }),
    );
    this.lastBookMs = performance.now() - t0;
    this.bookWs.tickAge();
    this.lastWsAgeMs = this.bookWs.lastMsgAgeMs;
    this.bookSource = this.bookWs.connected && this.bookWs.messages > 0 ? 'mixed' : 'rest';
  }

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

  private patchMarketPrices(tokenId: string, book: OrderBook): void {
    const mid =
      book.bids[0] && book.asks[0]
        ? (book.bids[0].price + book.asks[0].price) / 2
        : book.bids[0]?.price ?? book.asks[0]?.price;
    if (mid == null) return;
    for (const m of Array.from(this.cache.values())) {
      const tok = m.tokens.find((t) => t.tokenId === tokenId);
      if (!tok) continue;
      tok.price = mid;
      if (tok.outcome === 'YES') m.yesPrice = mid;
      if (tok.outcome === 'NO') m.noPrice = mid;
    }
  }

  get lastScanAt(): number {
    return this.lastScan;
  }
}
