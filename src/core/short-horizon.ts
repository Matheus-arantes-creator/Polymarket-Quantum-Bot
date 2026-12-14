import type { Market } from '../types/index.js';
import { parseUpDownSlug } from './updown.js';

/**
 * Mercados de 5, 15 e 60 min ficam fora do ciclo de decisão do modelo.
 * O Grok pode explicar depois, num comando separado. Não entra no onTick desses mercados.
 */
export function isShortHorizonMarket(market: { slug?: string; endDate?: string; question?: string }, nowMs = Date.now()): boolean {
  const slug = market.slug?.trim().toLowerCase() ?? '';
  if (parseUpDownSlug(slug)) return true;
  if (slug.includes('updown-5m') || slug.includes('updown-15m') || slug.includes('-up-or-down-')) {
    return true;
  }
  if (market.endDate) {
    const end = Date.parse(market.endDate);
    if (Number.isFinite(end)) {
      const left = end - nowMs;
      const text = `${slug} ${market.question ?? ''}`.toLowerCase();
      const upDown = text.includes('up or down') || text.includes('up/down') || text.includes('updown');
      if (upDown && left > 0 && left <= 60 * 60 * 1000) return true;
    }
  }
  return false;
}

export function isShortHorizon(market: Market, nowMs = Date.now()): boolean {
  return isShortHorizonMarket(market, nowMs);
}
