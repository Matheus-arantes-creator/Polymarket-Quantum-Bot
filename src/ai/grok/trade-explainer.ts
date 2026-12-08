import * as fs from 'node:fs';
import * as path from 'node:path';
import { env } from '../../config/env.js';
import type { Side } from '../../types/index.js';
import { childLogger } from '../../utils/logger.js';
import { grokClientFromEnv, type GrokClient, type JsonSchema } from './client.js';
import { ProbabilityEstimator } from './probability-estimator.js';

const log = childLogger('grok-explainer');
const EXPLANATIONS_FILE = 'grok-explanations.jsonl';

export const tradeExplanationJsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    explanation: { type: 'string', minLength: 1, maxLength: 280 },
  },
  required: ['explanation'],
} as const;

export type TradeExplanation = {
  explanation: string;
};

export type TradeAction = 'sent' | 'vetoed';

/** Facts already known when the order was sent or vetoed. No fresh lookup. */
export type TradeExplanationInput = {
  marketId: string;
  action: TradeAction;
  question: string;
  side: Side;
  price: number;
  sizeUsd: number;
  reason: string;
  botProbability: number | null;
  grokProbability: number | null;
};

export type ExplanationLine = {
  timestamp: string;
  marketId: string;
  action: TradeAction;
  explanation: string;
};

export type TradeExplainerOptions = {
  client: GrokClient;
  estimator: ProbabilityEstimator;
  enabled: boolean;
  dataDir: string;
  now?: () => number;
  writeLine?: (line: string) => void;
};

/**
 * One short English note after an order is sent or vetoed.
 * No web or X search. The call is not awaited by the hot loop.
 * It shares GROK_MAX_CALLS_PER_HOUR with the probability estimator.
 */
export class TradeExplainer {
  private readonly client: GrokClient;
  private readonly estimator: ProbabilityEstimator;
  private readonly enabled: boolean;
  private readonly dataDir: string;
  private readonly now: () => number;
  private readonly writeLine?: (line: string) => void;
  private chain: Promise<void> = Promise.resolve();

  constructor(options: TradeExplainerOptions) {
    this.client = options.client;
    this.estimator = options.estimator;
    this.enabled = options.enabled;
    this.dataDir = options.dataDir;
    this.now = options.now ?? Date.now;
    this.writeLine = options.writeLine;
  }

  static fromEnv(estimator: ProbabilityEstimator): TradeExplainer {
    return new TradeExplainer({
      client: grokClientFromEnv(),
      estimator,
      enabled: env.GROK_ENABLED,
      dataDir: env.DATA_DIR,
    });
  }

  whenIdle(): Promise<void> {
    return this.chain;
  }

  /** Schedules one explanation and returns immediately. */
  note(input: TradeExplanationInput): void {
    if (!this.enabled) return;
    try {
      if (!this.estimator.reserveCall()) {
        log.info({ marketId: input.marketId }, 'grok explanation skipped, hourly cap');
        return;
      }
      this.chain = this.chain.then(() => this.write(input)).catch((err) => {
        log.warn({ err: String(err), marketId: input.marketId }, 'trade explanation failed');
      });
    } catch (err) {
      log.warn({ err: String(err), marketId: input.marketId }, 'trade explanation failed');
    }
  }

  private async write(input: TradeExplanationInput): Promise<void> {
    const parsed = await this.client.completeStructured({
      input: buildExplanationPrompt(input),
      schemaName: 'TradeExplanation',
      schema: tradeExplanationJsonSchema as unknown as JsonSchema,
      parse: parseTradeExplanation,
    });
    if (!parsed) return;
    const line: ExplanationLine = {
      timestamp: new Date(this.now()).toISOString(),
      marketId: input.marketId,
      action: input.action,
      explanation: parsed.explanation,
    };
    const text = `${JSON.stringify(line)}\n`;
    if (this.writeLine) {
      this.writeLine(text);
      return;
    }
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.appendFileSync(path.join(this.dataDir, EXPLANATIONS_FILE), text, 'utf8');
  }
}

export function buildExplanationPrompt(input: TradeExplanationInput): string {
  return [
    'Explain this trading decision in one English sentence.',
    'Use at most 280 characters.',
    'Use only the facts below. Do not browse.',
    '',
    `Action: ${input.action}`,
    `Market: ${input.question}`,
    `Side: ${input.side}`,
    `Price: ${input.price}`,
    `Size USD: ${input.sizeUsd}`,
    `Bot YES probability: ${shown(input.botProbability)}`,
    `Grok YES probability: ${shown(input.grokProbability)}`,
    `Reason: ${input.reason}`,
  ].join('\n');
}

export function parseTradeExplanation(value: unknown): TradeExplanation {
  if (!value || typeof value !== 'object') {
    throw new Error('TradeExplanation is not an object');
  }
  const explanation = (value as { explanation?: unknown }).explanation;
  if (typeof explanation !== 'string' || explanation.length < 1 || explanation.length > 280) {
    throw new Error('TradeExplanation.explanation must be a short string');
  }
  return { explanation };
}

function shown(value: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : 'unknown';
}
