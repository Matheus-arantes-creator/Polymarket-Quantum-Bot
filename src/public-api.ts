/**
 * Superfície estável para o tradyn-server.
 * O servidor importa daqui. Este arquivo não importa o tradyn-server.
 */

export { feePerShare, feeUsd, readFeeSchedule, roundFeeUsd, DEFAULT_TAKER_RATE } from './core/fees.js';
export type { FeeSchedule } from './core/fees.js';
export { CTF_EXCHANGE, NEG_RISK_CTF_EXCHANGE, EXCHANGE_CONTRACTS, POLYGON_CAIP2, isOfficialExchange } from './core/contracts.js';
export { ROBOT_CATALOG, robotsForPlan, planAllows, isPlanId } from './core/plan.js';
export type { PlanId, MinPlan, RobotCatalogEntry } from './core/plan.js';
export {
  bestAsk,
  bestBid,
  emptyHooks,
} from './core/strategy.js';
export type {
  Strategy,
  TickContext,
  OrderIntention,
  RobotLimits,
  MarketView,
  BookView,
  PositionView,
  FillNotice,
  ResolutionNotice,
  Side,
  Outcome,
} from './core/strategy.js';
export { applyRobotLimits, ordersToSend } from './core/limits.js';
export { bookIsStale, inReduceOnlyWindow, exitPriceFor } from './core/risk-rules.js';
export {
  parseShortSlug,
  parseHourlySlug,
  parseUpDownSlug,
  shortSlug,
  hourlySlug,
  upDownWindows,
  windowStartUtc,
  UpDownDiscovery,
} from './core/updown.js';
export type { UpDownAsset, UpDownMinutes, UpDownWindow, GammaMarketHit } from './core/updown.js';
export { PaperVenue } from './core/paper-venue.js';
export type { PaperFill, PaperOrder, PaperTrade, BookSnap } from './core/paper-venue.js';
export { settlePaperPosition, marketResolvedYes } from './core/settlement.js';
export { RejectionBurst, EMPTY_BURST } from './core/rejection-burst.js';
export type { BurstState } from './core/rejection-burst.js';
export { HeartbeatLoop } from './core/heartbeat.js';
export {
  selectBuilderCode,
  builderLogLine,
  PUBLIC_BUILDER_TAKER_BPS,
  PUBLIC_BUILDER_MAKER_BPS,
  HOSTED_BUILDER_TAKER_BPS,
  HOSTED_BUILDER_MAKER_BPS,
} from './core/builder-fee.js';
export type { BuilderAudience, BuilderChoice } from './core/builder-fee.js';
export { isShortHorizonMarket, isShortHorizon } from './core/short-horizon.js';
export { createDutchBook, dutchBookConfigSchema, unpairedLegAction } from './strategies/dutch-book.js';
export type { DutchBookConfig } from './strategies/dutch-book.js';
