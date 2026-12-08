import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import * as path from 'node:path';
import { applyEnvAliases } from './env-aliases.js';
import { DEFAULT_BLOCKED_COUNTRIES } from '../core/geoblock-countries.js';

loadDotenv();
applyEnvAliases();

const bool = (def: boolean) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return def;
      return ['1', 'true', 'yes', 'on'].includes(v.toLowerCase());
    });

const num = (def: number) =>
  z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') return def;
      const n = Number(v);
      return Number.isFinite(n) ? n : def;
    });

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: num(3000),
  DATA_DIR: z.string().default('/data'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Trading mode — LIVE requires DRY_RUN=false + LIVE_ARMED=true + PRIVATE_KEY
  DRY_RUN: bool(true),
  LIVE_ARMED: bool(false),
  KILL_SWITCH: bool(false),
  TRADING_MODE: z.string().optional().default(''),
  PAPER_SLIPPAGE_BPS: num(15),
  PAPER_FILL_RATIO: num(0.85),

  // Polymarket / chain (official CLOB v2)
  PRIVATE_KEY: z.string().optional().default(''),
  PROXY_WALLET: z.string().optional().default(''),
  FUNDER_ADDRESS: z.string().optional().default(''),
  SIGNATURE_TYPE: num(1), // 0=EOA 1=POLY_PROXY 2=GNOSIS_SAFE (web proxy wallet uses 1)
  CHAIN_ID: num(137),
  CLOB_HOST: z.string().default('https://clob.polymarket.com'),
  GAMMA_HOST: z.string().default('https://gamma-api.polymarket.com'),
  // Close-only jurisdictions. A hit blocks new orders and still allows closes.
  BLOCKED_COUNTRIES: z.string().default(DEFAULT_BLOCKED_COUNTRIES),
  DATA_HOST: z.string().default('https://data-api.polymarket.com'),
  WS_HOST: z.string().default('wss://ws-subscriptions-clob.polymarket.com/ws/'),
  RPC_URL: z.string().default('https://polygon-rpc.com'),
  RPC_URL_FALLBACK: z.string().default('https://rpc.ankr.com/polygon'),
  CLOB_API_KEY: z.string().optional().default(''),
  CLOB_API_SECRET: z.string().optional().default(''),
  CLOB_API_PASSPHRASE: z.string().optional().default(''),
  BUILDER_CODE: z.string().optional().default(''),
  BUILDER_API_KEY: z.string().optional().default(''),
  BUILDER_SECRET: z.string().optional().default(''),
  BUILDER_PASSPHRASE: z.string().optional().default(''),

  // Capital & risk — small capital defaults, override for scale
  TOTAL_CAPITAL_USD: num(100),
  ORDER_SIZE_USD: num(5),
  MIN_ORDER_USD: num(1),
  MAX_ORDER_USD: num(25),
  SIZE_MODE: z
    .string()
    .optional()
    .transform((v) => (v === 'kelly' ? 'kelly' : 'fixed')),
  DEFAULT_MAX_POSITION_USD: num(15),
  DEFAULT_DAILY_LOSS_LIMIT_USD: num(10),
  DEFAULT_WEEKLY_LOSS_LIMIT_USD: num(25),
  DEFAULT_MIN_EDGE: num(0.02),
  KELLY_FRACTION: num(0.25),
  MAX_GAS_GWEI: num(80),
  MAX_SLIPPAGE_BPS: num(50),
  MIN_BOOK_DEPTH_USD: num(20),
  COMPOUND_PROFIT_TARGET_PCT: num(20),
  COMPOUND_SIZE_STEP_PCT: num(10),
  TICK_MS: num(50), // HOT loop target interval (ms) — was 8000, unusable for live
  GAMMA_REFRESH_MS: num(15_000), // universe refresh (discovery, not books)
  BOOK_FRESH_MS: num(400), // REST re-fetch if book older than this
  WS_MAX_ASSETS: num(60),
  REST_BOOK_CONCURRENCY: num(12),
  HOT_BOOK_MARKETS: num(20),
  MARKET_LIMIT: num(50),
  ORDER_PACING_MS: num(0), // no artificial delay between posts
  MAX_SIGNALS_PER_TICK: num(8),

  ENABLE_ARBITRAGE: bool(true),
  ENABLE_DUMP_HEDGE: bool(true),
  ENABLE_MARKET_MAKING: bool(true),
  ENABLE_CONVERGENCE: bool(true),
  ENABLE_WHALE_COPY: bool(false),

  ARB_TARGET_SUM: num(0.98),
  DUMP_HEDGE_TARGET_SUM: num(0.985),
  DUMP_THRESHOLD_PCT: num(0.08),
  DUMP_WINDOW_MS: num(180_000),

  MM_SPREAD_BPS: num(80),
  MM_ORDER_SIZE_USD: num(5),
  MM_MAX_INVENTORY_USD: num(25),
  MM_REQUOTE_MS: num(5_000),

  CONVERGENCE_MIN_PROB: num(0.65),
  CONVERGENCE_MAX_PROB: num(0.95),
  CONVERGENCE_MIN_EDGE: num(0.03),
  CONVERGENCE_HOURS_TO_RESOLVE_MAX: num(72),

  WHALE_ADDRESSES: z.string().optional().default(''),
  WHALE_MIN_WINRATE: num(0.55),
  WHALE_MIN_TRADES: num(20),
  WHALE_COPY_SIZE_PCT: num(0.25),

  AI_PROVIDER: z.enum(['none', 'openai', 'anthropic', 'xai', 'openrouter']).default('none'),
  AI_API_KEY: z.string().optional().default(''),
  AI_MODEL: z.string().default('grok-3-mini'),
  XAI_API_KEY: z.string().optional().default(''),
  GROK_ENABLED: bool(false),
  GROK_MODE: z.enum(['shadow', 'veto', 'ensemble']).default('shadow'),
  GROK_MODEL: z.string().default('grok-4.7'),
  GROK_MAX_CALLS_PER_HOUR: num(30),
  GROK_VETO_THRESHOLD: num(0.15),
  GROK_MIN_CONFIDENCE: num(0.6),
  GROK_WEIGHT: num(0.3),
  AI_BASE_URL: z.string().optional().default(''),
  NIGHTLY_REVIEW_CRON: z.string().default('0 3 * * *'),
  SELF_OPTIMIZE_AUTO_APPLY: bool(false),

  BINANCE_WS: z.string().default('wss://stream.binance.com:9443/ws'),
  BTC_SYMBOL: z.string().default('btcusdt'),
  ETH_SYMBOL: z.string().default('ethusdt'),

  TELEGRAM_BOT_TOKEN: z.string().optional().default(''),
  TELEGRAM_CHAT_ID: z.string().optional().default(''),
  TELEGRAM_ENABLED: bool(false),

  TAKER_FEE_BPS: num(0),
  MAKER_REBATE_BPS: num(0),
  GAS_COST_USD_EST: num(0.02),
});

export type Env = z.infer<typeof EnvSchema>;

function resolveDataDir(raw: string): string {
  if (raw === '/data' && process.platform === 'win32') {
    return path.resolve(process.cwd(), 'data');
  }
  if (raw.startsWith('./') || raw.startsWith('../')) {
    return path.resolve(process.cwd(), raw);
  }
  return raw;
}

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const base = parsed.data;
export const env: Env & { DATA_DIR: string } = {
  ...base,
  DATA_DIR: resolveDataDir(base.DATA_DIR),
};

/** True only when intentionally armed for real CLOB orders */
export function isLiveTrading(): boolean {
  return (
    !env.DRY_RUN &&
    env.LIVE_ARMED &&
    !env.KILL_SWITCH &&
    Boolean(env.PRIVATE_KEY && env.PRIVATE_KEY.length > 20)
  );
}

export function hasWalletCreds(): boolean {
  return Boolean(env.PRIVATE_KEY && env.PRIVATE_KEY.length > 20);
}

export function whaleAddressList(): string[] {
  return env.WHALE_ADDRESSES.split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function liveReadiness(): {
  canTradeLive: boolean;
  dryRun: boolean;
  liveArmed: boolean;
  hasKey: boolean;
  hasFunder: boolean;
  signatureType: number;
  blockers: string[];
} {
  const blockers: string[] = [];
  if (env.DRY_RUN) blockers.push('DRY_RUN=true');
  if (!env.LIVE_ARMED) blockers.push('LIVE_ARMED=false');
  if (env.KILL_SWITCH) blockers.push('KILL_SWITCH=true');
  if (!hasWalletCreds()) blockers.push('PRIVATE_KEY missing');
  if (env.SIGNATURE_TYPE === 1 && !env.FUNDER_ADDRESS && !env.PROXY_WALLET) {
    blockers.push('PROXY/FUNDER required for SIGNATURE_TYPE=1 (Polymarket proxy)');
  }
  return {
    canTradeLive: blockers.length === 0,
    dryRun: env.DRY_RUN,
    liveArmed: env.LIVE_ARMED,
    hasKey: hasWalletCreds(),
    hasFunder: Boolean(env.FUNDER_ADDRESS || env.PROXY_WALLET),
    signatureType: env.SIGNATURE_TYPE,
    blockers,
  };
}
