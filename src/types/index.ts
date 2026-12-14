export type Side = 'BUY' | 'SELL';
export type Outcome = 'YES' | 'NO';

export interface MarketToken {
  tokenId: string;
  outcome: Outcome;
  price?: number;
}

export interface Market {
  id: string;
  conditionId: string;
  question: string;
  slug?: string;
  endDate?: string;
  volume?: number;
  liquidity?: number;
  active: boolean;
  closed: boolean;
  tokens: MarketToken[];
  yesPrice: number;
  noPrice: number;
  category?: string;
  raw?: unknown;
}

export interface BookLevel {
  price: number;
  size: number;
}

export interface OrderBook {
  tokenId: string;
  bids: BookLevel[];
  asks: BookLevel[];
  tickSize: number;
  minOrderSize: number;
  lastTradePrice?: number;
  negRisk?: boolean;
  ts: number;
}

export interface StrategyConfig {
  id: string;
  name: string;
  enabled: boolean;
  capitalUsd: number;
  maxPositionUsd: number;
  dailyLossLimitUsd: number;
  weeklyLossLimitUsd: number;
  minEdge: number;
  preferMaker: boolean;
  params: Record<string, number | string | boolean>;
}

export interface Signal {
  strategyId: string;
  marketId: string;
  conditionId: string;
  tokenId: string;
  side: Side;
  price: number;
  sizeUsd: number;
  sizeShares: number;
  edge: number;
  confidence: number;
  reason: string;
  orderType: 'GTC' | 'FOK' | 'FAK' | 'GTD';
  preferMaker: boolean;
  meta?: Record<string, unknown>;
  createdAt: number;
}

export interface OrderIntent extends Signal {
  clientOrderId: string;
}

export interface Fill {
  id: string;
  strategyId: string;
  marketId: string;
  tokenId: string;
  side: Side;
  price: number;
  size: number;
  feeUsd: number;
  /** Preço em que daria para sair agora. Não é o preço desejado da ordem. */
  exitPrice?: number;
  dryRun: boolean;
  ts: number;
  reason?: string;
  orderId?: string;
}

export interface Position {
  strategyId: string;
  marketId: string;
  conditionId: string;
  tokenId: string;
  outcome: Outcome;
  shares: number;
  avgPrice: number;
  realizedPnl: number;
  updatedAt: number;
}

export interface StrategyState {
  strategyId: string;
  capitalUsd: number;
  allocatedUsd: number;
  realizedPnl: number;
  unrealizedPnl: number;
  dailyPnl: number;
  weeklyPnl: number;
  dayKey: string;
  weekKey: string;
  openOrders: number;
  tradeCount: number;
  winCount: number;
  lossCount: number;
  paused: boolean;
  sizeMultiplier: number; // compounding
  lastError?: string;
}

export interface TradeLogEntry {
  id: string;
  strategyId: string;
  marketId: string;
  question?: string;
  side: Side;
  price: number;
  size: number;
  edge: number;
  reason: string;
  result?: 'win' | 'loss' | 'open' | 'scratch';
  pnl?: number;
  dryRun: boolean;
  ts: number;
  meta?: Record<string, unknown>;
}

export interface RiskSnapshot {
  killSwitch: boolean;
  dryRun: boolean;
  totalCapital: number;
  totalPnl: number;
  dailyPnl: number;
  strategies: Record<string, StrategyState>;
}

export interface WhaleStats {
  address: string;
  trades: number;
  wins: number;
  winrate: number;
  pnl: number;
  consistency: number; // 0-1 score
  lastSeen: number;
}

export interface AiReviewResult {
  ts: number;
  summary: string;
  suggestions: Array<{
    strategyId: string;
    param: string;
    from: number | string | boolean;
    to: number | string | boolean;
    rationale: string;
  }>;
  applied: boolean;
}
