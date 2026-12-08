import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../../config/env.js';
import type { Market, OrderIntent } from '../../types/index.js';
import { childLogger } from '../../utils/logger.js';
import {
  botYesProbability,
  ProbabilityEstimator,
  toProbabilityMarket,
} from './probability-estimator.js';
import type { GrokMode } from './client.js';

const log = childLogger('grok-guard');
const GUARD_FILE = 'grok-guard.jsonl';

export type GuardAction = 'allow' | 'veto' | 'resize';

export type GuardDecision = {
  action: GuardAction;
  reason: string;
  sizeUsd: number;
  edge: number;
  botProbability: number;
  grokProbability: number | null;
  confidence: number | null;
  finalProbability: number | null;
};

export type GrokGuardOptions = {
  estimator: ProbabilityEstimator;
  enabled: boolean;
  mode: GrokMode;
  vetoThreshold: number;
  minConfidence: number;
  weight: number;
  dataDir: string;
  now?: () => number;
  writeLine?: (line: string) => void;
};

type GuardLog = {
  timestamp: string;
  marketId: string;
  mode: GrokMode;
  action: GuardAction;
  reason: string;
  sizeBefore: number;
  sizeAfter: number;
  botProbability: number;
  grokProbability: number | null;
  confidence: number | null;
  finalProbability: number | null;
};

/**
 * Veto and ensemble in front of an order the bot already sized.
 * A missing estimate never blocks the order and never opens a new one.
 * Grok cannot raise size above the bot's number.
 */
export class GrokGuard {
  private readonly estimator: ProbabilityEstimator;
  private readonly enabled: boolean;
  private readonly mode: GrokMode;
  private readonly vetoThreshold: number;
  private readonly minConfidence: number;
  private readonly weight: number;
  private readonly dataDir: string;
  private readonly now: () => number;
  private readonly writeLine?: (line: string) => void;

  constructor(options: GrokGuardOptions) {
    this.estimator = options.estimator;
    this.enabled = options.enabled;
    this.mode = options.mode;
    this.vetoThreshold = finiteOr(options.vetoThreshold, 0.15);
    this.minConfidence = finiteOr(options.minConfidence, 0.6);
    this.weight = finiteOr(options.weight, 0.3);
    this.dataDir = options.dataDir;
    this.now = options.now ?? Date.now;
    this.writeLine = options.writeLine;
  }

  static fromEnv(estimator = ProbabilityEstimator.fromEnv()): GrokGuard {
    return new GrokGuard({
      estimator,
      enabled: env.GROK_ENABLED,
      mode: env.GROK_MODE,
      vetoThreshold: env.GROK_VETO_THRESHOLD,
      minConfidence: env.GROK_MIN_CONFIDENCE,
      weight: env.GROK_WEIGHT,
      dataDir: env.DATA_DIR,
    });
  }

  /** True only when this guard may change an order. Shadow stays a no-op here. */
  applies(): boolean {
    return this.enabled && (this.mode === 'veto' || this.mode === 'ensemble');
  }

  /**
   * Review one existing order. Size in the result is never above intent.sizeUsd.
   * Does not throw.
   */
  async review(intent: OrderIntent, market: Market): Promise<GuardDecision> {
    const original = intent.sizeUsd > 0 ? intent.sizeUsd : 0;
    const botProbability = botYesProbability(market, [intent]);
    const untouched = (reason: string): GuardDecision => ({
      action: 'allow',
      reason,
      sizeUsd: original,
      edge: intent.edge,
      botProbability,
      grokProbability: null,
      confidence: null,
      finalProbability: null,
    });

    if (!this.applies() || original <= 0) {
      return untouched(original <= 0 ? 'sem ordem do bot' : 'grok fora de veto/ensemble');
    }

    let decision: GuardDecision;
    try {
      const estimate = await this.estimator.consult(toProbabilityMarket(market, [intent]));
      if (!estimate) {
        decision = untouched('sem estimativa do grok');
      } else if (this.mode === 'veto') {
        decision = this.decideVeto(intent, market, botProbability, estimate.probability, estimate.confidence);
      } else {
        decision = this.decideEnsemble(intent, market, botProbability, estimate.probability, estimate.confidence);
      }
    } catch (err) {
      log.warn({ err: String(err), marketId: intent.marketId }, 'grok guard failed');
      decision = untouched('falha do grok');
    }

    decision.sizeUsd = Math.min(original, Math.max(0, decision.sizeUsd));
    if (decision.sizeUsd <= 0 && decision.action !== 'allow') decision.action = 'veto';
    if (decision.edge > intent.edge) decision.edge = intent.edge;
    this.persist(intent, decision);
    return decision;
  }

  private decideVeto(
    intent: OrderIntent,
    market: Market,
    botYes: number,
    grokYes: number,
    confidence: number,
  ): GuardDecision {
    const base = {
      edge: intent.edge,
      botProbability: botYes,
      grokProbability: grokYes,
      confidence,
      finalProbability: null as number | null,
    };
    if (confidence < this.minConfidence) {
      return {
        ...base,
        action: 'allow',
        reason: `confiança ${fmt(confidence)} abaixo de ${fmt(this.minConfidence)}`,
        sizeUsd: intent.sizeUsd,
      };
    }
    const yesBet = bettingYes(intent, market);
    const gap = (yesBet ? botYes : 1 - botYes) - (yesBet ? grokYes : 1 - grokYes);
    if (gap > this.vetoThreshold) {
      return {
        ...base,
        action: 'veto',
        reason: `veto: grok ${fmt(grokYes)} contra a aposta do bot ${fmt(botYes)} (folga ${fmt(gap)} > ${fmt(this.vetoThreshold)})`,
        sizeUsd: 0,
      };
    }
    return {
      ...base,
      action: 'allow',
      reason: `veto: folga ${fmt(gap)} dentro de ${fmt(this.vetoThreshold)}`,
      sizeUsd: intent.sizeUsd,
    };
  }

  private decideEnsemble(
    intent: OrderIntent,
    market: Market,
    botYes: number,
    grokYes: number,
    confidence: number,
  ): GuardDecision {
    const finalYes = blendYesProbability(botYes, intent.confidence, grokYes, confidence, this.weight);
    const outcome = tokenOutcome(intent, market);
    const finalToken = outcome === 'NO' ? 1 - finalYes : finalYes;
    const newEdge = intent.side === 'BUY' ? finalToken - intent.price : intent.price - finalToken;
    const sizeUsd = sizeAfterEnsemble(intent.sizeUsd, intent.edge, newEdge);
    const edge = newEdge < intent.edge ? newEdge : intent.edge;
    if (sizeUsd <= 0) {
      return {
        action: 'veto',
        reason: `ensemble: probabilidade ${fmt(finalYes)} tira a vantagem da aposta`,
        sizeUsd: 0,
        edge: Math.min(intent.edge, newEdge),
        botProbability: botYes,
        grokProbability: grokYes,
        confidence,
        finalProbability: finalYes,
      };
    }
    if (sizeUsd < intent.sizeUsd) {
      return {
        action: 'resize',
        reason: `ensemble: probabilidade ${fmt(finalYes)}, tamanho ${fmt(intent.sizeUsd)} para ${fmt(sizeUsd)}`,
        sizeUsd,
        edge,
        botProbability: botYes,
        grokProbability: grokYes,
        confidence,
        finalProbability: finalYes,
      };
    }
    return {
      action: 'allow',
      reason: `ensemble: probabilidade ${fmt(finalYes)} não reduz a ordem`,
      sizeUsd: intent.sizeUsd,
      edge: intent.edge,
      botProbability: botYes,
      grokProbability: grokYes,
      confidence,
      finalProbability: finalYes,
    };
  }

  private persist(intent: OrderIntent, decision: GuardDecision): void {
    const line: GuardLog = {
      timestamp: new Date(this.now()).toISOString(),
      marketId: intent.marketId,
      mode: this.mode,
      action: decision.action,
      reason: decision.reason,
      sizeBefore: intent.sizeUsd,
      sizeAfter: decision.sizeUsd,
      botProbability: decision.botProbability,
      grokProbability: decision.grokProbability,
      confidence: decision.confidence,
      finalProbability: decision.finalProbability,
    };
    try {
      const text = `${JSON.stringify(line)}\n`;
      if (this.writeLine) {
        this.writeLine(text);
        return;
      }
      fs.mkdirSync(this.dataDir, { recursive: true });
      fs.appendFileSync(path.join(this.dataDir, GUARD_FILE), text, 'utf8');
    } catch (err) {
      log.warn({ err: String(err) }, 'grok guard log failed');
    }
  }
}

/** Grok's blend weight, never above 0.5 and never below 0. */
export function cappedGrokWeight(weight: number): number {
  if (!Number.isFinite(weight) || weight <= 0) return 0;
  return Math.min(weight, 0.5);
}

/**
 * Confidence-weighted average. Grok's cap is GROK_WEIGHT, hard-capped at 0.5,
 * then multiplied by Grok's confidence. The bot keeps the rest, times its confidence.
 */
export function blendYesProbability(
  botProbability: number,
  botConfidence: number,
  grokProbability: number,
  grokConfidence: number,
  grokWeight: number,
): number {
  const cap = cappedGrokWeight(grokWeight);
  const gW = cap * clamp01(grokConfidence);
  const bW = (1 - cap) * clamp01(botConfidence);
  const denom = gW + bW;
  if (denom <= 0) return clamp01(botProbability);
  return clamp01((bW * botProbability + gW * grokProbability) / denom);
}

/** Shrink or cancel. Never returns more than originalSize. */
export function sizeAfterEnsemble(originalSize: number, oldEdge: number, newEdge: number): number {
  if (!(originalSize > 0)) return 0;
  if (!(newEdge > 0)) return 0;
  if (!(oldEdge > 0)) return originalSize;
  if (newEdge >= oldEdge) return originalSize;
  return Math.min(originalSize, originalSize * (newEdge / oldEdge));
}

function bettingYes(intent: OrderIntent, market: Market): boolean {
  const outcome = tokenOutcome(intent, market);
  return outcome === 'YES' ? intent.side === 'BUY' : intent.side === 'SELL';
}

function tokenOutcome(intent: OrderIntent, market: Market): 'YES' | 'NO' {
  return market.tokens.find((token) => token.tokenId === intent.tokenId)?.outcome ?? 'YES';
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function fmt(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}
