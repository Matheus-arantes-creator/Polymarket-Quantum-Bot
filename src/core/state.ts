import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import { dayKey, weekKey, id } from '../utils/math.js';
import type {
  AiReviewResult,
  Fill,
  Position,
  StrategyConfig,
  StrategyState,
  TradeLogEntry,
} from '../types/index.js';

const log = childLogger('state');

interface DbShape {
  kv: Record<string, unknown>;
  strategyState: Record<string, StrategyState>;
  strategyConfig: Record<string, StrategyConfig>;
  positions: Record<string, Position>; // key strategyId:tokenId
  trades: TradeLogEntry[];
  fills: Fill[];
  aiReviews: AiReviewResult[];
  alerts: Array<{ id: string; ts: number; level: string; message: string }>;
}

/**
 * File-backed state (JSON) — no native deps.
 * Persists under DATA_DIR for Railway volume compatibility.
 * Caps in-memory trade/fill/alert history to keep files small.
 */
export class StateManager {
  private filePath: string;
  private db: DbShape;
  private dirty = false;
  private flushTimer: NodeJS.Timeout | null = null;

  constructor(dataDir = env.DATA_DIR) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'quantum-state.json');
    this.db = this.load();
    this.scheduleFlush();
    log.info({ filePath: this.filePath }, 'State store ready');
  }

  private empty(): DbShape {
    return {
      kv: {},
      strategyState: {},
      strategyConfig: {},
      positions: {},
      trades: [],
      fills: [],
      aiReviews: [],
      alerts: [],
    };
  }

  private load(): DbShape {
    try {
      if (!fs.existsSync(this.filePath)) return this.empty();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DbShape>;
      return {
        ...this.empty(),
        ...parsed,
        kv: parsed.kv ?? {},
        strategyState: parsed.strategyState ?? {},
        strategyConfig: parsed.strategyConfig ?? {},
        positions: parsed.positions ?? {},
        trades: parsed.trades ?? [],
        fills: parsed.fills ?? [],
        aiReviews: parsed.aiReviews ?? [],
        alerts: parsed.alerts ?? [],
      };
    } catch (e) {
      log.warn({ err: String(e) }, 'corrupt state — starting fresh');
      return this.empty();
    }
  }

  private markDirty(): void {
    this.dirty = true;
  }

  private scheduleFlush(): void {
    this.flushTimer = setInterval(() => this.flush(), 2000);
    if (this.flushTimer.unref) this.flushTimer.unref();
  }

  flush(): void {
    if (!this.dirty) return;
    try {
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 0), 'utf8');
      fs.renameSync(tmp, this.filePath);
      this.dirty = false;
    } catch (e) {
      log.error({ err: String(e) }, 'state flush failed');
    }
  }

  getKv<T>(key: string, fallback: T): T {
    if (!(key in this.db.kv)) return fallback;
    return this.db.kv[key] as T;
  }

  setKv(key: string, value: unknown): void {
    this.db.kv[key] = value;
    this.markDirty();
  }

  ensureStrategyState(cfg: StrategyConfig): StrategyState {
    const existing = this.getStrategyState(cfg.id);
    if (existing) return existing;
    const st: StrategyState = {
      strategyId: cfg.id,
      capitalUsd: cfg.capitalUsd,
      allocatedUsd: 0,
      realizedPnl: 0,
      unrealizedPnl: 0,
      dailyPnl: 0,
      weeklyPnl: 0,
      dayKey: dayKey(),
      weekKey: weekKey(),
      openOrders: 0,
      tradeCount: 0,
      winCount: 0,
      lossCount: 0,
      paused: !cfg.enabled,
      sizeMultiplier: 1,
    };
    this.saveStrategyState(st);
    return st;
  }

  getStrategyState(strategyId: string): StrategyState | null {
    return this.db.strategyState[strategyId] ?? null;
  }

  saveStrategyState(st: StrategyState): void {
    const dk = dayKey();
    const wk = weekKey();
    if (st.dayKey !== dk) {
      st.dailyPnl = 0;
      st.dayKey = dk;
    }
    if (st.weekKey !== wk) {
      st.weeklyPnl = 0;
      st.weekKey = wk;
    }
    this.db.strategyState[st.strategyId] = { ...st };
    this.markDirty();
  }

  getAllStrategyStates(): StrategyState[] {
    return Object.values(this.db.strategyState);
  }

  saveStrategyConfig(cfg: StrategyConfig): void {
    this.db.strategyConfig[cfg.id] = { ...cfg, params: { ...cfg.params } };
    this.markDirty();
  }

  getStrategyConfig(strategyId: string): StrategyConfig | null {
    return this.db.strategyConfig[strategyId] ?? null;
  }

  getAllStrategyConfigs(): StrategyConfig[] {
    return Object.values(this.db.strategyConfig);
  }

  upsertPosition(pos: Position): void {
    const key = `${pos.strategyId}:${pos.tokenId}`;
    this.db.positions[key] = { ...pos };
    this.markDirty();
  }

  getPositions(strategyId?: string): Position[] {
    const all = Object.values(this.db.positions);
    if (strategyId) return all.filter((p) => p.strategyId === strategyId);
    return all;
  }

  logTrade(entry: TradeLogEntry): void {
    this.db.trades.unshift(entry);
    if (this.db.trades.length > 5000) this.db.trades.length = 5000;
    this.markDirty();
  }

  getTrades(limit = 200, strategyId?: string): TradeLogEntry[] {
    const list = strategyId
      ? this.db.trades.filter((t) => t.strategyId === strategyId)
      : this.db.trades;
    return list.slice(0, limit);
  }

  logFill(fill: Fill): void {
    this.db.fills.unshift(fill);
    if (this.db.fills.length > 5000) this.db.fills.length = 5000;
    this.markDirty();
  }

  saveAiReview(review: AiReviewResult): void {
    this.db.aiReviews.unshift(review);
    if (this.db.aiReviews.length > 100) this.db.aiReviews.length = 100;
    this.markDirty();
  }

  getLatestAiReview(): AiReviewResult | null {
    return this.db.aiReviews[0] ?? null;
  }

  addAlert(level: string, message: string): void {
    this.db.alerts.unshift({ id: id('alert'), ts: Date.now(), level, message });
    if (this.db.alerts.length > 500) this.db.alerts.length = 500;
    this.markDirty();
  }

  getAlerts(limit = 100): Array<{ id: string; ts: number; level: string; message: string }> {
    return this.db.alerts.slice(0, limit);
  }

  applyFillToState(fill: Fill, st: StrategyState): StrategyState {
    const notional = fill.price * fill.size;
    const fee = fill.feeUsd;
    if (fill.side === 'BUY') {
      st.allocatedUsd += notional + fee;
      st.realizedPnl -= fee;
      st.dailyPnl -= fee;
      st.weeklyPnl -= fee;
    } else {
      st.allocatedUsd = Math.max(0, st.allocatedUsd - notional);
      st.realizedPnl -= fee;
      st.dailyPnl -= fee;
      st.weeklyPnl -= fee;
    }
    st.tradeCount += 1;
    this.saveStrategyState(st);
    return st;
  }

  close(): void {
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flush();
  }
}
