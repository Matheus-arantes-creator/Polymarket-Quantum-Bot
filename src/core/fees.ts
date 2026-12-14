/**
 * Taxa taker da Polymarket, por mercado.
 * Fórmula: fee = C × rate × [p × (1 - p)]^exponent
 * https://docs.polymarket.com/trading/fees
 * O cronograma vem de market.trading.feeSchedule na Gamma.
 * https://docs.polymarket.com/market-data/market-details
 * Sem cronograma, o padrão é 0,05 × p × (1 - p), e o chamador pode trocar a taxa.
 * Com takerOnly, o maker não paga taxa de plataforma.
 */

export interface FeeSchedule {
  rate: number;
  exponent: number;
  takerOnly: boolean;
  rebateRate: number;
}

export const DEFAULT_TAKER_RATE = 0.05;

export function readFeeSchedule(raw: unknown): FeeSchedule | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const rate = Number(row.rate);
  const exponent = Number(row.exponent ?? 1);
  if (!Number.isFinite(rate) || rate < 0) return null;
  if (!Number.isFinite(exponent) || exponent < 0) return null;
  return {
    rate,
    exponent,
    takerOnly: row.takerOnly !== false,
    rebateRate: Number.isFinite(Number(row.rebateRate)) ? Number(row.rebateRate) : 0,
  };
}

/** Taxa em USDC por share, antes de multiplicar pela quantidade. */
export function feePerShare(
  price: number,
  schedule: FeeSchedule | null,
  fallbackRate = DEFAULT_TAKER_RATE,
): number {
  if (!Number.isFinite(price) || price <= 0 || price >= 1) return 0;
  const rate = schedule?.rate ?? fallbackRate;
  const exponent = schedule?.exponent ?? 1;
  const curve = price * (1 - price);
  return rate * Math.pow(curve, exponent);
}

/**
 * Arredondamento da doc: 5 casas, e abaixo de 0,00001 USDC vira zero.
 * https://docs.polymarket.com/trading/fees
 */
export function roundFeeUsd(fee: number): number {
  if (!Number.isFinite(fee) || fee <= 0) return 0;
  const rounded = Math.round(fee * 100_000) / 100_000;
  return rounded < 0.00001 ? 0 : rounded;
}

export function feeUsd(input: {
  shares: number;
  price: number;
  schedule: FeeSchedule | null;
  role: 'taker' | 'maker';
  fallbackRate?: number;
}): number {
  if (input.role === 'maker' && (input.schedule == null || input.schedule.takerOnly)) {
    return 0;
  }
  const perShare = feePerShare(input.price, input.schedule, input.fallbackRate);
  return roundFeeUsd(input.shares * perShare);
}
