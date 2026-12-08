import * as fs from 'node:fs';
import { blendYesProbability } from './guard.js';

const LOG_LOSS_EPS = 1e-6;
const SMALL_SAMPLE = 50;

export type YesNo = 0 | 1;

export type ForecasterScore = {
  name: string;
  brier: number | null;
  logLoss: number | null;
};

export type VetoSummary = {
  cancelled: number;
  resolved: number;
  unresolved: number;
  hypotheticalPnlUsd: number;
};

export type CalibrationReport = {
  date: string;
  loggedMarkets: number;
  resolvedMarkets: number;
  smallSample: boolean;
  scores: ForecasterScore[];
  vetoes: VetoSummary;
};

export type CalibrationInput = {
  shadowText: string;
  guardText: string;
  gammaHost?: string;
  /** Blend weight when the guard log has no finalProbability. Capped at 0.5 by the ensemble formula. */
  grokWeight?: number;
  now?: Date;
  fetchImpl?: typeof fetch;
};

type Forecast = {
  price: number | null;
  priceAt: string;
  bot: number | null;
  grok: number | null;
  grokConfidence: number | null;
  probsAt: string;
  ensemble: number | null;
  ensembleAt: string;
};

type VetoOrder = {
  marketId: string;
  sizeUsd: number;
  botProbability: number | null;
};

const FORECASTERS = ['preço do mercado', 'modelo do bot', 'Grok', 'ensemble'] as const;

export function brierScore(pairs: Array<{ p: number; y: YesNo }>): number | null {
  if (pairs.length === 0) return null;
  let sum = 0;
  for (const pair of pairs) sum += (clamp01(pair.p) - pair.y) ** 2;
  return sum / pairs.length;
}

export function logLoss(pairs: Array<{ p: number; y: YesNo }>): number | null {
  if (pairs.length === 0) return null;
  let sum = 0;
  for (const pair of pairs) {
    const p = Math.min(1 - LOG_LOSS_EPS, Math.max(LOG_LOSS_EPS, pair.p));
    sum += -(pair.y * Math.log(p) + (1 - pair.y) * Math.log(1 - p));
  }
  return sum / pairs.length;
}

/**
 * Hypothetical settlement of one cancelled order at the logged YES price.
 * Betting YES wins only if the market resolved YES. Returns null when the price cannot pay out.
 */
export function vetoHypotheticalPnl(
  sizeUsd: number,
  yesPrice: number,
  betYes: boolean,
  outcomeYes: boolean,
): number | null {
  if (!(sizeUsd > 0) || !(yesPrice > 0) || !(yesPrice < 1)) return null;
  if (betYes) return outcomeYes ? sizeUsd * (1 / yesPrice - 1) : -sizeUsd;
  const noPrice = 1 - yesPrice;
  if (!(noPrice > 0) || !(noPrice < 1)) return null;
  return outcomeYes ? -sizeUsd : sizeUsd * (1 / noPrice - 1);
}

/** YES resolved to 1, NO to 0. Unresolved, cancelled, or mid prices return null. */
export function yesOutcome(raw: unknown): YesNo | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const prices = asStringList(row.outcomePrices).map(Number);
  const yes = prices[0];
  if (!Number.isFinite(yes)) return null;
  const status = String(row.umaResolutionStatus ?? '').toLowerCase();
  const closed = row.closed === true || row.closed === 'true';
  const pinned = yes >= 0.99 || yes <= 0.01;
  const resolved = status === 'resolved' || (closed && pinned);
  if (!resolved) return null;
  if (yes >= 0.99) return 1;
  if (yes <= 0.01) return 0;
  return null;
}

export async function calibrate(input: CalibrationInput): Promise<CalibrationReport> {
  const weight = Number.isFinite(input.grokWeight) ? (input.grokWeight as number) : 0.3;
  const host = (input.gammaHost ?? 'https://gamma-api.polymarket.com').replace(/\/$/, '');
  const fetchImpl = input.fetchImpl ?? fetch;
  const now = input.now ?? new Date();
  const { forecasts, vetoes, ids } = collect(input.shadowText, input.guardText);

  const outcomes = new Map<string, YesNo | null>();
  for (const id of ids) {
    try {
      const raw = await fetchGammaMarket(host, id, fetchImpl);
      outcomes.set(id, yesOutcome(raw));
    } catch {
      outcomes.set(id, null);
    }
  }

  const scored: Array<{ price: number; bot: number; grok: number; ensemble: number; y: YesNo }> = [];
  for (const [id, forecast] of forecasts) {
    const y = outcomes.get(id);
    if (y === undefined || y === null) continue;
    if (forecast.price === null || forecast.bot === null || forecast.grok === null) continue;
    const ensemble =
      forecast.ensemble ??
      blendYesProbability(
        forecast.bot,
        1,
        forecast.grok,
        forecast.grokConfidence ?? 1,
        weight,
      );
    scored.push({
      price: forecast.price,
      bot: forecast.bot,
      grok: forecast.grok,
      ensemble,
      y,
    });
  }

  const columns: Array<{ name: (typeof FORECASTERS)[number]; key: 'price' | 'bot' | 'grok' | 'ensemble' }> = [
    { name: 'preço do mercado', key: 'price' },
    { name: 'modelo do bot', key: 'bot' },
    { name: 'Grok', key: 'grok' },
    { name: 'ensemble', key: 'ensemble' },
  ];
  const scores: ForecasterScore[] = columns.map((column) => {
    const pairs = scored.map((row) => ({ p: row[column.key], y: row.y }));
    return { name: column.name, brier: brierScore(pairs), logLoss: logLoss(pairs) };
  });

  let vetoResolved = 0;
  let vetoUnresolved = 0;
  let hypothetical = 0;
  for (const veto of vetoes) {
    const y = outcomes.get(veto.marketId);
    const forecast = forecasts.get(veto.marketId);
    const price = forecast?.price ?? null;
    const bot = veto.botProbability ?? forecast?.bot ?? null;
    if (y === undefined || y === null || price === null || bot === null) {
      vetoUnresolved += 1;
      continue;
    }
    const pnl = bot === price ? 0 : vetoHypotheticalPnl(veto.sizeUsd, price, bot > price, y === 1);
    if (pnl === null) {
      vetoUnresolved += 1;
      continue;
    }
    vetoResolved += 1;
    hypothetical += pnl;
  }

  return {
    date: now.toISOString().slice(0, 10),
    loggedMarkets: ids.length,
    resolvedMarkets: scored.length,
    smallSample: scored.length < SMALL_SAMPLE,
    scores,
    vetoes: {
      cancelled: vetoes.length,
      resolved: vetoResolved,
      unresolved: vetoUnresolved,
      hypotheticalPnlUsd: hypothetical,
    },
  };
}

export function readJsonlFile(file: string): string {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw err;
  }
}

export function renderTerminal(report: CalibrationReport): string {
  return renderBody(report, false);
}

export function renderMarkdown(report: CalibrationReport): string {
  return renderBody(report, true);
}

async function fetchGammaMarket(host: string, id: string, fetchImpl: typeof fetch): Promise<unknown | null> {
  const url = `${host}/markets?id=${encodeURIComponent(id)}`;
  const response = await fetchImpl(url, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;
  const body = (await response.json()) as unknown;
  if (Array.isArray(body)) {
    const match = body.find((row) => row && typeof row === 'object' && String((row as { id?: unknown }).id) === id);
    return match ?? body[0] ?? null;
  }
  return body;
}

function collect(shadowText: string, guardText: string): {
  forecasts: Map<string, Forecast>;
  vetoes: VetoOrder[];
  ids: string[];
} {
  const forecasts = new Map<string, Forecast>();
  const ids = new Set<string>();
  const vetoes: VetoOrder[] = [];

  for (const row of parseLines(shadowText)) {
    const marketId = asId(row.marketId);
    if (!marketId) continue;
    ids.add(marketId);
    const forecast = ensure(forecasts, marketId);
    const at = asTime(row.timestamp);
    const price = unit(row.price);
    const bot = unit(row.botProbability);
    const grok = unit(row.grokProbability);
    if (price !== null && at >= forecast.priceAt) {
      forecast.price = price;
      forecast.priceAt = at;
    }
    if (bot !== null && grok !== null && at >= forecast.probsAt) {
      forecast.bot = bot;
      forecast.grok = grok;
      forecast.grokConfidence = unit(row.confidence);
      forecast.probsAt = at;
    }
  }

  for (const row of parseLines(guardText)) {
    const marketId = asId(row.marketId);
    if (!marketId) continue;
    ids.add(marketId);
    const forecast = ensure(forecasts, marketId);
    const at = asTime(row.timestamp);
    const bot = unit(row.botProbability);
    const grok = unit(row.grokProbability);
    const ensemble = unit(row.finalProbability);
    if (bot !== null && grok !== null && at >= forecast.probsAt) {
      forecast.bot = bot;
      forecast.grok = grok;
      forecast.grokConfidence = unit(row.confidence);
      forecast.probsAt = at;
    }
    if (ensemble !== null && at >= forecast.ensembleAt) {
      forecast.ensemble = ensemble;
      forecast.ensembleAt = at;
    }
    const mode = typeof row.mode === 'string' ? row.mode : 'veto';
    if (row.action === 'veto' && mode === 'veto') {
      const size = typeof row.sizeBefore === 'number' && Number.isFinite(row.sizeBefore) ? row.sizeBefore : 0;
      vetoes.push({ marketId, sizeUsd: size, botProbability: bot });
    }
  }

  return { forecasts, vetoes, ids: [...ids].sort() };
}

function ensure(map: Map<string, Forecast>, id: string): Forecast {
  const found = map.get(id);
  if (found) return found;
  const created: Forecast = {
    price: null,
    priceAt: '',
    bot: null,
    grok: null,
    grokConfidence: null,
    probsAt: '',
    ensemble: null,
    ensembleAt: '',
  };
  map.set(id, created);
  return created;
}

function renderBody(report: CalibrationReport, markdown: boolean): string {
  const lines: string[] = [];
  lines.push(markdown ? '# Calibração' : 'Calibração');
  lines.push('');
  lines.push(`Data: ${report.date}`);
  lines.push(`Mercados nos logs: ${report.loggedMarkets}`);
  lines.push(`Mercados resolvidos: ${report.resolvedMarkets}`);
  lines.push('');
  if (report.smallSample) {
    lines.push(
      'Aviso: amostra pequena (menos de 50 mercados resolvidos). Estes números não bastam para uma conclusão.',
    );
    lines.push('');
  }
  if (report.resolvedMarkets === 0) {
    lines.push('Nenhum mercado resolvido com preço, modelo do bot e Grok no log. Sem Brier score nem log loss.');
    lines.push('');
  } else if (markdown) {
    lines.push('| Previsor | Brier | Log loss |');
    lines.push('| --- | ---: | ---: |');
    for (const score of report.scores) {
      lines.push(`| ${score.name} | ${fmt(score.brier)} | ${fmt(score.logLoss)} |`);
    }
    lines.push('');
  } else {
    lines.push(`${padEnd('Previsor', 20)}${padStart('Brier', 10)}${padStart('Log loss', 10)}`);
    for (const score of report.scores) {
      lines.push(`${padEnd(score.name, 20)}${padStart(fmt(score.brier), 10)}${padStart(fmt(score.logLoss), 10)}`);
    }
    lines.push('');
  }
  lines.push(
    'Menor Brier e menor log loss indicam previsão mais próxima do resultado neste conjunto. Não é caixa realizado e não descreve o que vem depois.',
  );
  lines.push('');
  lines.push(markdown ? '## Veto' : 'Veto');
  lines.push('');
  lines.push(`Ordens canceladas: ${report.vetoes.cancelled}`);
  lines.push(`Com resolução conhecida: ${report.vetoes.resolved}`);
  lines.push(`Sem resolução ou sem preço: ${report.vetoes.unresolved}`);
  lines.push(
    `Resultado hipotético, se essas ordens tivessem sido enviadas ao preço do log: ${report.vetoes.hypotheticalPnlUsd.toFixed(2)} USD`,
  );
  lines.push('');
  lines.push(
    'O valor hipotético soma o que cada ordem cancelada pelo veto teria pago ou perdido na resolução. Uma observação por mercado, a mais recente. Ensemble usa finalProbability do log quando existe. Sem ela, a média usa GROK_WEIGHT com teto 0.5 e a confiança do Grok. A confiança do bot entra como 1 porque o log não a guarda.',
  );
  lines.push('');
  return lines.join('\n');
}

function parseLines(text: string): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const value = JSON.parse(trimmed) as unknown;
      if (value && typeof value === 'object') rows.push(value as Record<string, unknown>);
    } catch {
      continue;
    }
  }
  return rows;
}

function asStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

function asId(value: unknown): string {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function asTime(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function unit(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 0 || value > 1) return null;
  return value;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function fmt(value: number | null): string {
  if (value === null) return 'sem amostra';
  return value.toFixed(4);
}

function padEnd(text: string, width: number): string {
  return text.length >= width ? text : text + ' '.repeat(width - text.length);
}

function padStart(text: string, width: number): string {
  return text.length >= width ? text : ' '.repeat(width - text.length) + text;
}
