import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../../config/env.js';
import type { Market, Signal } from '../../types/index.js';
import { childLogger } from '../../utils/logger.js';
import { grokClientFromEnv, type GrokClient, type GrokMode, type GrokServerTool } from './client.js';
import type { ProbabilityEstimate } from './schemas.js';

const log = childLogger('grok-shadow');

const HOUR_MS = 60 * 60 * 1000;
const SHADOW_FILE = 'grok-shadow.jsonl';

const SEARCH_TOOLS: readonly GrokServerTool[] = [
  { type: 'web_search' },
  { type: 'x_search' },
];

/** What the estimator needs. `price` is logged in shadow mode and never sent to the model. */
export type ProbabilityMarket = {
  marketId: string;
  question: string;
  resolutionRules: string;
  endDate?: string;
  price: number;
  botProbability: number;
};

export type ShadowLine = {
  timestamp: string;
  marketId: string;
  price: number;
  botProbability: number;
  grokProbability: number;
  confidence: number;
  sources: string[];
};

export type ProbabilityEstimatorOptions = {
  client: GrokClient;
  enabled: boolean;
  mode: GrokMode;
  maxCallsPerHour: number;
  dataDir: string;
  now?: () => number;
  writeLine?: (line: string) => void;
};

/**
 * Independent YES probability. Shadow mode appends a JSON line and does not
 * touch signals or orders. The prompt omits the market price so the model
 * is not anchored.
 */
export class ProbabilityEstimator {
  private readonly client: GrokClient;
  private readonly enabled: boolean;
  private readonly mode: GrokMode;
  private readonly maxCallsPerHour: number;
  private readonly dataDir: string;
  private readonly now: () => number;
  private readonly writeLine?: (line: string) => void;
  private readonly attempts: number[] = [];
  private readonly attemptedAt = new Map<string, number>();
  /** Last consult per market, so veto/ensemble reuse an hour's call instead of failing open. */
  private readonly consulted = new Map<string, { at: number; estimate: ProbabilityEstimate | null }>();
  private readonly queue: ProbabilityMarket[] = [];
  private readonly queued = new Set<string>();
  private pumping = false;
  private chain: Promise<void> = Promise.resolve();

  constructor(options: ProbabilityEstimatorOptions) {
    this.client = options.client;
    this.enabled = options.enabled;
    this.mode = options.mode;
    const cap = Math.floor(options.maxCallsPerHour);
    this.maxCallsPerHour = Number.isFinite(cap) ? Math.max(0, cap) : 30;
    this.dataDir = options.dataDir;
    this.now = options.now ?? Date.now;
    this.writeLine = options.writeLine;
  }

  static fromEnv(): ProbabilityEstimator {
    return new ProbabilityEstimator({
      client: grokClientFromEnv(),
      enabled: env.GROK_ENABLED,
      mode: env.GROK_MODE,
      maxCallsPerHour: env.GROK_MAX_CALLS_PER_HOUR,
      dataDir: env.DATA_DIR,
    });
  }

  /** Resolves when the background shadow queue is idle. */
  whenIdle(): Promise<void> {
    return this.chain;
  }

  /**
   * Ask for an independent estimate. The numeric price is not part of the prompt.
   * Returns null when the client is disabled.
   */
  estimate(market: ProbabilityMarket): Promise<ProbabilityEstimate | null> {
    return this.client.probabilityEstimate(buildProbabilityPrompt(market), SEARCH_TOOLS);
  }

  /**
   * One budgeted estimate for veto/ensemble. Null means "no Grok this time":
   * disabled, hourly cap, or a failed call. Does not throw.
   */
  async consult(market: ProbabilityMarket): Promise<ProbabilityEstimate | null> {
    if (!this.enabled) return null;
    const now = this.now();
    const hit = this.consulted.get(market.marketId);
    if (hit && now - hit.at < HOUR_MS) return hit.estimate;
    if (!this.takeBudget(now)) return null;
    this.attemptedAt.set(market.marketId, now);
    let estimate: ProbabilityEstimate | null = null;
    try {
      estimate = await this.estimate(market);
    } catch (err) {
      log.warn({ err: String(err), marketId: market.marketId }, 'grok consult failed');
      estimate = null;
    }
    this.consulted.set(market.marketId, { at: now, estimate });
    return estimate;
  }

  /**
   * One shadow observation. No-op unless enabled and mode is shadow.
   * Does not throw. Does not mutate the input.
   */
  async record(market: ProbabilityMarket): Promise<ShadowLine | null> {
    if (!this.isShadow()) return null;
    const now = this.now();
    if (this.seenThisHour(market.marketId, now)) return null;
    if (!this.takeBudget(now)) return null;
    this.attemptedAt.set(market.marketId, now);
    try {
      const estimate = await this.estimate(market);
      if (!estimate) return null;
      const line: ShadowLine = {
        timestamp: new Date(now).toISOString(),
        marketId: market.marketId,
        price: market.price,
        botProbability: market.botProbability,
        grokProbability: estimate.probability,
        confidence: estimate.confidence,
        sources: estimate.sources.slice(),
      };
      this.append(line);
      return line;
    } catch (err) {
      log.warn({ err: String(err), marketId: market.marketId }, 'shadow estimate failed');
      return null;
    }
  }

  /**
   * Fire-and-forget shadow notes for markets already evaluated.
   * Call this only after order decisions. It never awaits the network.
   */
  note(markets: Market[], signals: Signal[]): void {
    if (!this.isShadow()) return;
    try {
      const now = this.now();
      for (const market of markets) {
        if (this.queued.has(market.id) || this.seenThisHour(market.id, now)) continue;
        this.queue.push(toProbabilityMarket(market, signals));
        this.queued.add(market.id);
      }
      this.kick();
    } catch (err) {
      log.warn({ err: String(err) }, 'shadow note failed');
    }
  }

  private isShadow(): boolean {
    return this.enabled && this.mode === 'shadow';
  }

  private seenThisHour(marketId: string, now: number): boolean {
    const at = this.attemptedAt.get(marketId);
    return at !== undefined && now - at < HOUR_MS;
  }

  /**
   * Takes one slot from the shared hourly cap.
   * Shadow, veto, ensemble, and the trade explainer all use this counter.
   */
  reserveCall(): boolean {
    if (!this.enabled) return false;
    return this.takeBudget(this.now());
  }

  private hasBudget(now: number): boolean {
    this.dropOldAttempts(now);
    return this.attempts.length < this.maxCallsPerHour;
  }

  private takeBudget(now: number): boolean {
    if (!this.hasBudget(now)) return false;
    this.attempts.push(now);
    return true;
  }

  private dropOldAttempts(now: number): void {
    const keepFrom = now - HOUR_MS;
    while (this.attempts.length > 0 && this.attempts[0] < keepFrom) {
      this.attempts.shift();
    }
  }

  private kick(): void {
    if (this.pumping) return;
    this.pumping = true;
    this.chain = this.pump();
  }

  private async pump(): Promise<void> {
    try {
      for (;;) {
        if (!this.hasBudget(this.now())) return;
        const next = this.queue.shift();
        if (!next) return;
        this.queued.delete(next.marketId);
        await this.record(next);
      }
    } finally {
      this.pumping = false;
      if (this.queue.length > 0 && this.hasBudget(this.now())) this.kick();
    }
  }

  private append(line: ShadowLine): void {
    const text = `${JSON.stringify(line)}\n`;
    if (this.writeLine) {
      this.writeLine(text);
      return;
    }
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.appendFileSync(path.join(this.dataDir, SHADOW_FILE), text, 'utf8');
  }
}

export function buildProbabilityPrompt(market: ProbabilityMarket): string {
  const end = market.endDate && market.endDate.trim() ? market.endDate.trim() : 'unknown';
  return [
    'Estimate the probability that this prediction market resolves YES.',
    'Search the web and X yourself. Make an independent estimate.',
    'No market price is provided. Do not assume one.',
    '',
    `Question: ${market.question}`,
    `Resolution rules: ${market.resolutionRules}`,
    `End date: ${end}`,
  ].join('\n');
}

export function resolutionRulesOf(market: Market): string {
  const raw = market.raw;
  if (raw && typeof raw === 'object') {
    const row = raw as Record<string, unknown>;
    for (const key of ['description', 'rules', 'resolutionSource'] as const) {
      const value = row[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return 'Resolution rules were not provided.';
}

/** Implied YES probability from the strongest signal, else the YES price. */
export function botYesProbability(market: Market, signals: Signal[]): number {
  const related = signals.filter((signal) => signal.marketId === market.id);
  if (related.length === 0) return clamp01(market.yesPrice);
  const best = related.reduce((left, right) =>
    right.edge * right.confidence > left.edge * left.confidence ? right : left,
  );
  const outcome = market.tokens.find((token) => token.tokenId === best.tokenId)?.outcome ?? 'YES';
  let implied = best.side === 'BUY' ? best.price + best.edge : best.price - best.edge;
  if (outcome === 'NO') implied = 1 - implied;
  return clamp01(implied);
}

export function toProbabilityMarket(market: Market, signals: Signal[]): ProbabilityMarket {
  return {
    marketId: market.id,
    question: market.question,
    resolutionRules: resolutionRulesOf(market),
    endDate: market.endDate,
    price: market.yesPrice,
    botProbability: botYesProbability(market, signals),
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
