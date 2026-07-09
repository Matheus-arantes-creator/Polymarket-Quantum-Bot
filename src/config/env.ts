import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';
import path from 'node:path';

loadDotenv();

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
  PORT: num(3000),
  DATA_DIR: z.string().default('/data'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  // Trading mode
  DRY_RUN: bool(true),
  KILL_SWITCH: bool(false),
  PAPER_SLIPPAGE_BPS: num(15),
  PAPER_FILL_RATIO: num(0.85),

  // Polymarket / chain
  PRIVATE_KEY: z.string().optional().default(''),
  PROXY_WALLET: z.string().optional().default(''),
  FUNDER_ADDRESS: z.string().optional().default(''),
  SIGNATURE_TYPE: num(0),
  CHAIN_ID: num(137),
  CLOB_HOST: z.string().default('https://clob.polymarket.com'),
  GAMMA_HOST: z.string().default('https://gamma-api.polymarket.com'),
  DATA_HOST: z.string().default('https://data-api.polymarket.com'),
  WS_HOST: z.string().default('wss://ws-subscriptions-clob.polymarket.com/ws/'),
  RPC_URL: z.string().default('https://polygon-rpc.com'),
  RPC_URL_FALLBACK: z.string().default('https://rpc.ankr.com/polygon'),
  CLOB_API_KEY: z.string().optional().default(''),
  CLOB_API_SECRET: z.string().optional().default(''),
  CLOB_API_PASSPHRASE: z.string().optional().default(''),

  // Capital & risk
  TOTAL_CAPITAL_USD: num(100),
  // YOU choose: USD notional per Polymarket order (paper or live)
  ORDER_SIZE_USD: num(5),
  MIN_ORDER_USD: num(1),
  MAX_ORDER_USD: num(50),
  // fixed = always ORDER_SIZE_USD; kelly = Kelly then clamp to ORDER_SIZE_USD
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

export function isLiveTrading(): boolean {
  return !env.DRY_RUN && !env.KILL_SWITCH && Boolean(env.PRIVATE_KEY);
}

export function whaleAddressList(): string[] {
  return env.WHALE_ADDRESSES.split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}
