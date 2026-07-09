/** Clamp value between min and max */
export function clamp(x: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, x));
}

/** Round to tick size (e.g. 0.01) */
export function roundToTick(price: number, tick = 0.01): number {
  if (tick <= 0) return price;
  return Math.round(price / tick) * tick;
}

/** Safe number parse */
export function n(v: unknown, fallback = 0): number {
  const x = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(x) ? x : fallback;
}

/**
 * Quarter-Kelly (or configurable fraction) position sizing.
 * f* = edge / odds; edge ≈ p - price for binary long YES,
 * odds ≈ (1 - price) / price for binary.
 */
export function kellySizeUsd(opts: {
  bankroll: number;
  winProb: number;
  price: number; // entry price of the outcome token
  kellyFraction?: number; // 0.25 = quarter Kelly
  maxUsd: number;
}): number {
  const { bankroll, winProb, price, kellyFraction = 0.25, maxUsd } = opts;
  if (price <= 0 || price >= 1 || bankroll <= 0) return 0;
  const p = clamp(winProb, 0.01, 0.99);
  const b = (1 - price) / price; // net odds
  const q = 1 - p;
  const f = (p * b - q) / b;
  if (f <= 0) return 0;
  const raw = bankroll * f * kellyFraction;
  return clamp(raw, 0, maxUsd);
}

/** Expected value after fees for buying outcome at `price` with model prob `p` */
export function expectedValue(opts: {
  modelProb: number;
  price: number;
  feeBps?: number;
  gasUsd?: number;
  sizeUsd?: number;
}): number {
  const fee = (opts.feeBps ?? 0) / 10_000;
  const size = opts.sizeUsd ?? 1;
  const gas = opts.gasUsd ?? 0;
  // EV per $1 notional roughly: modelProb * (1/price - 1) wait — for binary tokens,
  // profit if win: (1 - price) per share, loss if lose: price per share.
  // EV/share = p*(1-price) - (1-p)*price = p - price
  const edgePerShare = opts.modelProb - opts.price;
  const feeCost = opts.price * fee; // approximate fee on notional
  const gasPerShare = size > 0 ? gas / (size / Math.max(opts.price, 0.01)) : 0;
  return edgePerShare - feeCost - gasPerShare;
}

/** Simple Sharpe-like ratio from PnL series */
export function sharpeLike(returns: number[]): number {
  if (returns.length < 2) return 0;
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance =
    returns.reduce((a, b) => a + (b - mean) ** 2, 0) / (returns.length - 1);
  const std = Math.sqrt(variance);
  if (std === 0) return 0;
  return mean / std;
}

/** Brownian-motion style vol-scaled probability nudge for crypto-linked markets */
export function bmProbNudge(opts: {
  mid: number;
  refReturn: number; // recent underlying return e.g. BTC 5m
  beta?: number;
  vol?: number;
}): number {
  const beta = opts.beta ?? 0.15;
  const vol = opts.vol ?? 0.02;
  const shock = beta * (opts.refReturn / Math.max(vol, 1e-6));
  // logistic around mid
  const z = Math.log(opts.mid / (1 - opts.mid + 1e-9)) + shock;
  const p = 1 / (1 + Math.exp(-z));
  return clamp(p, 0.02, 0.98);
}

export function dayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export function weekKey(d = new Date()): string {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${t.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export function id(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}
