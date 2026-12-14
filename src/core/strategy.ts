import type { ZodType } from 'zod';
import type { FeeSchedule } from './fees.js';
import type { MinPlan } from './plan.js';

export type Side = 'BUY' | 'SELL';
export type Outcome = 'YES' | 'NO';

export interface RobotLimits {
  stopWinUsd: number;
  stopLossUsd: number;
  maxPositionUsd: number;
  maxOrderUsd: number;
  maxOpenPositions: number;
  killSwitch: boolean;
}

export interface BookLevel {
  price: number;
  size: number;
}

export interface BookView {
  tokenId: string;
  bids: BookLevel[];
  asks: BookLevel[];
  ts: number;
}

export interface MarketView {
  id: string;
  conditionId: string;
  question: string;
  slug?: string;
  endDate?: string;
  closed?: boolean;
  umaResolutionStatus?: string;
  tokens: Array<{ tokenId: string; outcome: Outcome; price?: number }>;
  feeSchedule: FeeSchedule | null;
}

export interface PositionView {
  strategyId: string;
  marketId: string;
  conditionId: string;
  tokenId: string;
  outcome: Outcome;
  shares: number;
  avgPrice: number;
}

export interface OrderIntention {
  strategyId: string;
  marketId: string;
  conditionId: string;
  tokenId: string;
  outcome: Outcome;
  side: Side;
  price: number;
  sizeUsd: number;
  sizeShares: number;
  orderType: 'GTC' | 'FOK' | 'FAK' | 'GTD';
  preferMaker: boolean;
  reason: string;
  reduceOnly?: boolean;
}

export interface TickContext {
  now: number;
  mode: 'paper' | 'real';
  tenantId: string;
  markets: MarketView[];
  books: Record<string, BookView>;
  positions: PositionView[];
  openOrders: number;
  capitalUsd: number;
  realizedTodayUsd: number;
  limits: RobotLimits;
  /** O robô calcula, e o runner não envia as ordens. */
  shadow: boolean;
}

export interface FillNotice {
  strategyId: string;
  marketId: string;
  tokenId: string;
  side: Side;
  price: number;
  exitPrice: number;
  size: number;
  feeUsd: number;
  ts: number;
}

export interface ResolutionNotice {
  marketId: string;
  yesWins: boolean;
}

export interface Strategy {
  readonly id: string;
  readonly minPlan: MinPlan;
  describe(): { name: string; summary: string };
  readonly configSchema: ZodType;
  defaultConfig(): unknown;
  onTick(ctx: TickContext): OrderIntention[] | Promise<OrderIntention[]>;
  onFill(fill: FillNotice): void;
  onResolution(event: ResolutionNotice): void;
}

export function bestAsk(book: BookView | undefined): number | null {
  const price = book?.asks[0]?.price;
  return price != null && price > 0 ? price : null;
}

export function bestBid(book: BookView | undefined): number | null {
  const price = book?.bids[0]?.price;
  return price != null && price > 0 ? price : null;
}

export function emptyHooks(): Pick<Strategy, 'onFill' | 'onResolution'> {
  return {
    onFill() {},
    onResolution() {},
  };
}
