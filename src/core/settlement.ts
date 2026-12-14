/**
 * Fecha posição paper no resultado oficial (1 ou 0 no token YES).
 * O payout é 1 USDC por share vencedora e 0 na perdedora.
 */

export interface SettledPosition {
  payoutUsd: number;
  costUsd: number;
  realizedPnlUsd: number;
}

export function settlePaperPosition(input: {
  outcome: 'YES' | 'NO';
  shares: number;
  avgPrice: number;
  yesWins: boolean;
}): SettledPosition {
  const wins = input.outcome === 'YES' ? input.yesWins : !input.yesWins;
  const payoutUsd = wins ? input.shares : 0;
  const costUsd = input.shares * input.avgPrice;
  return {
    payoutUsd,
    costUsd,
    realizedPnlUsd: payoutUsd - costUsd,
  };
}

export function marketResolvedYes(input: {
  closed?: boolean;
  umaResolutionStatus?: string;
  yesPrice?: number;
  noPrice?: number;
}): boolean | null {
  const status = (input.umaResolutionStatus ?? '').toLowerCase();
  if (status === 'resolved_yes' || status === 'yes') return true;
  if (status === 'resolved_no' || status === 'no') return false;
  if (input.yesPrice === 1 || input.noPrice === 0) return true;
  if (input.yesPrice === 0 || input.noPrice === 1) return false;
  if (input.closed && input.yesPrice === 1) return true;
  if (input.closed && input.yesPrice === 0) return false;
  return null;
}
