/**
 * Regras do cemitério de bots (rajada, book velho, reduce-only, preço de saída).
 * O contador de rejeição fica fora daqui, em rejection-burst.ts, porque precisa sobreviver a restart.
 */

export function bookIsStale(book: { ts: number } | undefined, now: number, maxAgeMs: number): boolean {
  if (!book || !Number.isFinite(book.ts)) return true;
  return now - book.ts > maxAgeMs;
}

/** Perto da resolução só reduz posição. leadMs é a janela, por exemplo 30_000. */
export function inReduceOnlyWindow(now: number, endMs: number | null, leadMs: number): boolean {
  if (endMs == null || !Number.isFinite(endMs)) return false;
  const left = endMs - now;
  return left >= 0 && left <= leadMs;
}

/**
 * Preço que daria para sair agora: quem comprou olha o bid, quem vendeu olha o ask.
 * Não é o preço desejado da ordem.
 */
export function exitPriceFor(side: 'BUY' | 'SELL', bid: number | null, ask: number | null): number | null {
  if (side === 'BUY') return bid != null && bid > 0 ? bid : null;
  return ask != null && ask > 0 ? ask : null;
}
