import * as cron from 'node-cron';
import { env } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import type { StateManager } from '../core/state.js';
import type { BaseStrategy } from '../strategies/base.js';
import type { AiReviewResult, TradeLogEntry } from '../types/index.js';

const log = childLogger('self-optimizer');

/**
 * Nightly review of trade history → parameter suggestions.
 * Uses local heuristics always; optional LLM when AI_* is configured.
 * Auto-apply only if SELF_OPTIMIZE_AUTO_APPLY=true (default false).
 */
export class SelfOptimizer {
  private task: cron.ScheduledTask | null = null;

  constructor(
    private state: StateManager,
    private strategies: BaseStrategy[],
  ) {}

  start(): void {
    if (!cron.validate(env.NIGHTLY_REVIEW_CRON)) {
      log.warn({ cron: env.NIGHTLY_REVIEW_CRON }, 'Invalid cron — nightly review disabled');
      return;
    }
    this.task = cron.schedule(env.NIGHTLY_REVIEW_CRON, () => {
      void this.runReview().catch((e) => log.error({ err: String(e) }, 'review failed'));
    });
    log.info({ cron: env.NIGHTLY_REVIEW_CRON }, 'Self-optimizer scheduled');
  }

  stop(): void {
    this.task?.stop();
    this.task = null;
  }

  async runReview(): Promise<AiReviewResult> {
    const trades = this.state.getTrades(500);
    const byStrategy = new Map<string, TradeLogEntry[]>();
    for (const t of trades) {
      const arr = byStrategy.get(t.strategyId) ?? [];
      arr.push(t);
      byStrategy.set(t.strategyId, arr);
    }

    const suggestions: AiReviewResult['suggestions'] = [];
    const lines: string[] = [`Reviewed ${trades.length} trades.`];

    for (const strat of this.strategies) {
      const list = byStrategy.get(strat.id) ?? [];
      const cfg = strat.getConfig();
      if (list.length < 5) {
        lines.push(`${strat.id}: only ${list.length} trades — keep defaults.`);
        continue;
      }

      const edges = list.map((t) => t.edge);
      const avgEdge = edges.reduce((a, b) => a + b, 0) / edges.length;
      const wins = list.filter((t) => t.result === 'win').length;
      const losses = list.filter((t) => t.result === 'loss').length;
      const decided = wins + losses;
      const wr = decided > 0 ? wins / decided : 0.5;
      const pnl = list.reduce((a, t) => a + (t.pnl ?? 0), 0);

      lines.push(
        `${strat.id}: n=${list.length} wr=${(wr * 100).toFixed(1)}% avgEdge=${avgEdge.toFixed(4)} pnl≈${pnl.toFixed(2)}`,
      );

      // Heuristic adjustments
      if (wr < 0.45 && decided >= 10) {
        const next = Math.min(0.1, Number(cfg.minEdge) + 0.005);
        suggestions.push({
          strategyId: strat.id,
          param: 'minEdge',
          from: cfg.minEdge,
          to: next,
          rationale: `Winrate ${(wr * 100).toFixed(0)}% low — raise minEdge`,
        });
      }
      if (wr > 0.6 && avgEdge > cfg.minEdge * 1.5 && decided >= 15) {
        const next = Math.max(0.005, cfg.minEdge - 0.003);
        suggestions.push({
          strategyId: strat.id,
          param: 'minEdge',
          from: cfg.minEdge,
          to: next,
          rationale: `Strong performance — slightly lower minEdge to capture more flow`,
        });
      }
      if (pnl < -cfg.dailyLossLimitUsd * 2) {
        const next = Math.max(3, cfg.maxPositionUsd * 0.8);
        suggestions.push({
          strategyId: strat.id,
          param: 'maxPositionUsd',
          from: cfg.maxPositionUsd,
          to: next,
          rationale: 'Cumulative losses — reduce max position 20%',
        });
      }

      // Strategy-specific
      if (strat.id === 'arb' && avgEdge < 0.01 && list.length > 20) {
        const from = Number(cfg.params.targetSum ?? 0.98);
        suggestions.push({
          strategyId: strat.id,
          param: 'params.targetSum',
          from,
          to: Math.max(0.95, from - 0.005),
          rationale: 'Tight arb edges observed — slightly stricter target sum',
        });
      }
      if (strat.id === 'mm' && pnl < 0 && list.length > 30) {
        const from = Number(cfg.params.spreadBps ?? 80);
        suggestions.push({
          strategyId: strat.id,
          param: 'params.spreadBps',
          from,
          to: from + 10,
          rationale: 'MM losing — widen spread 10 bps',
        });
      }
    }

    // Optional LLM narrative
    let llmExtra = '';
    if (env.AI_PROVIDER !== 'none' && env.AI_API_KEY) {
      try {
        llmExtra = await this.callLlm(lines.join('\n'), suggestions);
      } catch (e) {
        log.warn({ err: String(e) }, 'LLM review failed — using heuristics only');
      }
    }

    const summary = [lines.join('\n'), llmExtra].filter(Boolean).join('\n\n');
    let applied = false;

    if (env.SELF_OPTIMIZE_AUTO_APPLY && suggestions.length) {
      for (const s of suggestions) {
        const strat = this.strategies.find((x) => x.id === s.strategyId);
        if (!strat) continue;
        if (s.param.startsWith('params.')) {
          const key = s.param.slice('params.'.length);
          strat.updateConfig({ params: { [key]: s.to } });
        } else if (s.param === 'minEdge') {
          strat.updateConfig({ minEdge: Number(s.to) });
        } else if (s.param === 'maxPositionUsd') {
          strat.updateConfig({ maxPositionUsd: Number(s.to) });
        }
      }
      applied = true;
      log.info({ n: suggestions.length }, 'Auto-applied optimization suggestions');
    }

    const result: AiReviewResult = {
      ts: Date.now(),
      summary,
      suggestions,
      applied,
    };
    this.state.saveAiReview(result);
    this.state.addAlert('info', `Self-review: ${suggestions.length} suggestions (applied=${applied})`);
    log.info({ suggestions: suggestions.length, applied }, 'Review complete');
    return result;
  }

  private async callLlm(context: string, suggestions: AiReviewResult['suggestions']): Promise<string> {
    const base =
      env.AI_BASE_URL ||
      (env.AI_PROVIDER === 'xai'
        ? 'https://api.x.ai/v1'
        : env.AI_PROVIDER === 'openrouter'
          ? 'https://openrouter.ai/api/v1'
          : env.AI_PROVIDER === 'anthropic'
            ? 'https://api.anthropic.com/v1'
            : 'https://api.openai.com/v1');

    // OpenAI-compatible chat completions path (works for xAI / OpenRouter / OpenAI)
    if (env.AI_PROVIDER === 'anthropic') {
      return 'Anthropic path: configure OpenAI-compatible proxy or extend client.';
    }

    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.2,
        messages: [
          {
            role: 'system',
            content:
              'You are a quant risk officer reviewing a Polymarket multi-strategy bot. Be concise. Focus on positive EV after fees, small-capital safety, and compounding. Do not invent fills.',
          },
          {
            role: 'user',
            content: `Trade summary:\n${context}\n\nHeuristic suggestions:\n${JSON.stringify(suggestions, null, 2)}\n\nWrite a short executive review (max 250 words) and any extra param ideas.`,
          },
        ],
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }
}
