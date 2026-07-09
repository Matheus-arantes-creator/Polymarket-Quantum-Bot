import WebSocket from 'ws';
import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { n } from '../utils/math.js';
import type { BookLevel, OrderBook } from '../types/index.js';

const log = childLogger('book-ws');

type BookHandler = (tokenId: string, book: OrderBook, source: 'ws' | 'rest') => void;

/**
 * Polymarket CLOB market WebSocket — sub-second book updates.
 * Channel: wss://ws-subscriptions-clob.polymarket.com/ws/market
 * Docs: Polymarket CLOB WS market channel (book / price_change / last_trade_price)
 */
export class BookWebSocket {
  private ws: WebSocket | null = null;
  private subscribed = new Set<string>();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private pingTimer: NodeJS.Timeout | null = null;
  private intentionalClose = false;
  private onBook: BookHandler | null = null;
  public lastMsgAt = 0;
  public lastMsgAgeMs = 0;
  public messages = 0;
  public connected = false;
  public lastRttHintMs = 0;

  constructor(private url = env.WS_HOST.replace(/\/$/, '') + (env.WS_HOST.includes('/ws') ? '' : '/market')) {
    // normalize to .../ws/market if base is .../ws/
    if (this.url.endsWith('/ws/') || this.url.endsWith('/ws')) {
      this.url = this.url.replace(/\/?$/, '/') + 'market';
    }
    if (!this.url.includes('market')) {
      this.url = 'wss://ws-subscriptions-clob.polymarket.com/ws/market';
    }
  }

  setHandler(fn: BookHandler): void {
    this.onBook = fn;
  }

  start(): void {
    this.intentionalClose = false;
    this.connect();
  }

  stop(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
    this.connected = false;
  }

  /** Replace subscription set (hot tokens). Debounced by caller. */
  subscribe(tokenIds: string[]): void {
    const next = tokenIds.filter(Boolean).slice(0, 80);
    const same =
      next.length === this.subscribed.size && next.every((id) => this.subscribed.has(id));
    this.subscribed = new Set(next);
    if (!this.connected || same || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.sendSub(next);
  }

  private connect(): void {
    try {
      this.ws = new WebSocket(this.url);
      this.ws.on('open', () => {
        this.connected = true;
        log.info({ url: this.url, n: this.subscribed.size }, 'CLOB market WS open');
        if (this.subscribed.size) this.sendSub(Array.from(this.subscribed));
        if (this.pingTimer) clearInterval(this.pingTimer);
        this.pingTimer = setInterval(() => {
          try {
            if (this.ws?.readyState === WebSocket.OPEN) this.ws.ping();
          } catch {
            /* ignore */
          }
        }, 15_000);
      });
      this.ws.on('message', (raw) => this.handleMessage(String(raw)));
      this.ws.on('close', () => {
        this.connected = false;
        log.warn('CLOB market WS closed');
        if (!this.intentionalClose) {
          this.reconnectTimer = setTimeout(() => this.connect(), 800);
        }
      });
      this.ws.on('error', (err) => log.debug({ err: String(err) }, 'CLOB WS error'));
    } catch (e) {
      log.warn({ err: String(e) }, 'CLOB WS connect failed');
      if (!this.intentionalClose) {
        this.reconnectTimer = setTimeout(() => this.connect(), 1500);
      }
    }
  }

  private sendSub(assets: string[]): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    // Polymarket market channel subscribe payload (assets_ids)
    const payload = JSON.stringify({
      assets_ids: assets,
      type: 'market',
      custom_feature_enabled: true,
    });
    this.ws.send(payload);
    log.info({ count: assets.length }, 'WS subscribed assets');
  }

  private handleMessage(raw: string): void {
    const t0 = performance.now();
    this.messages += 1;
    this.lastMsgAt = Date.now();
    try {
      const msg = JSON.parse(raw) as Record<string, unknown> | unknown[];
      // sometimes array of events
      const events = Array.isArray(msg) ? msg : [msg];
      for (const ev of events) {
        if (!ev || typeof ev !== 'object') continue;
        const e = ev as Record<string, unknown>;
        const eventType = String(e.event_type ?? e.type ?? '');
        const asset =
          String(e.asset_id ?? e.assetId ?? e.market ?? '') ||
          (Array.isArray(e.price_changes) ? '' : '');

        if (eventType === 'book' || e.bids || e.asks) {
          const tokenId = asset || String(e.asset_id ?? '');
          if (!tokenId) continue;
          const book = this.toBook(tokenId, e);
          this.onBook?.(tokenId, book, 'ws');
        } else if (eventType === 'price_change' || e.price_changes) {
          // incremental — best-effort top of book refresh via price_changes
          const changes = (e.price_changes as Array<Record<string, unknown>>) ?? [];
          for (const ch of changes) {
            const tokenId = String(ch.asset_id ?? asset ?? '');
            if (!tokenId) continue;
            // if full book not present, patch mids via synthetic thin book
            const bestBid = n(ch.best_bid ?? ch.bb, 0);
            const bestAsk = n(ch.best_ask ?? ch.ba, 0);
            if (bestBid <= 0 && bestAsk <= 0) continue;
            const book: OrderBook = {
              tokenId,
              bids: bestBid > 0 ? [{ price: bestBid, size: n(ch.best_bid_size ?? 1, 1) }] : [],
              asks: bestAsk > 0 ? [{ price: bestAsk, size: n(ch.best_ask_size ?? 1, 1) }] : [],
              tickSize: 0.01,
              minOrderSize: 1,
              ts: Date.now(),
            };
            this.onBook?.(tokenId, book, 'ws');
          }
        } else if (eventType === 'last_trade_price' && asset) {
          // ignore for books; strategies can use mid path
        }
      }
    } catch {
      // non-json heartbeats
    }
    this.lastRttHintMs = performance.now() - t0;
    this.lastMsgAgeMs = 0;
  }

  private toBook(tokenId: string, e: Record<string, unknown>): OrderBook {
    const toLevels = (arr: unknown, desc: boolean): BookLevel[] => {
      if (!Array.isArray(arr)) return [];
      const levels = arr
        .map((x) => {
          if (Array.isArray(x)) return { price: n(x[0]), size: n(x[1]) };
          const o = x as { price?: string | number; size?: string | number };
          return { price: n(o.price), size: n(o.size) };
        })
        .filter((l) => l.price > 0 && l.size > 0);
      levels.sort((a, b) => (desc ? b.price - a.price : a.price - b.price));
      return levels;
    };
    return {
      tokenId,
      bids: toLevels(e.bids, true),
      asks: toLevels(e.asks, false),
      tickSize: n(e.tick_size ?? e.tickSize, 0.01),
      minOrderSize: n(e.min_order_size ?? 1, 1),
      lastTradePrice: e.last_trade_price != null ? n(e.last_trade_price) : undefined,
      negRisk: Boolean(e.neg_risk ?? e.negRisk),
      ts: Date.now(),
    };
  }

  tickAge(): void {
    if (this.lastMsgAt) this.lastMsgAgeMs = Date.now() - this.lastMsgAt;
  }
}
