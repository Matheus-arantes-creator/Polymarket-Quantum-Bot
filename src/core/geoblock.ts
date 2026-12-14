import { env, isLiveTrading } from '../config/env.js';
import { childLogger } from '../utils/logger.js';
import {
  matchingBlockedCode,
  parseBlockedCountries,
} from './geoblock-countries.js';

const log = childLogger('geoblock');

export const GEOBLOCK_URL = 'https://polymarket.com/api/geoblock';
export const GEOBLOCK_REFRESH_MS = 6 * 60 * 60 * 1000;

export type GeoblockVerdict = {
  closeOnly: boolean;
  reason: string;
};

type LogFn = (fields: Record<string, unknown>, message: string) => void;

export type GeoblockOptions = {
  blockedCountries: readonly string[];
  fetchImpl?: typeof fetch;
  log?: LogFn;
  /** paper nunca bloqueia ordem nova. real continua bloqueando. */
  tradingMode?: 'paper' | 'real';
};

const CLOSED: GeoblockVerdict = {
  closeOnly: true,
  reason: 'geoblock sem consulta bem-sucedida',
};

/**
 * Close-only gate. A failed check blocks new orders.
 * Closing an existing position stays allowed.
 * The IP from the geoblock payload is never logged.
 */
export class Geoblock {
  private readonly blocked: ReadonlySet<string>;
  private readonly fetchImpl: typeof fetch;
  private readonly logLine: LogFn;
  private readonly tradingMode: 'paper' | 'real';
  private verdict: GeoblockVerdict = CLOSED;
  private timer: ReturnType<typeof setInterval> | null = null;
  private inflight: Promise<void> = Promise.resolve();

  constructor(options: GeoblockOptions) {
    this.blocked = new Set(options.blockedCountries.map((code) => code.trim().toUpperCase()).filter(Boolean));
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logLine = options.log ?? ((fields, message) => log.warn(fields, message));
    this.tradingMode = options.tradingMode ?? 'real';
  }

  static fromEnv(fetchImpl?: typeof fetch): Geoblock {
    return new Geoblock({
      blockedCountries: parseBlockedCountries(env.BLOCKED_COUNTRIES),
      fetchImpl,
      tradingMode: isLiveTrading() ? 'real' : 'paper',
    });
  }

  /** Already allows new orders. Does not call the network. */
  static open(): Geoblock {
    const gate = new Geoblock({
      blockedCountries: [],
      fetchImpl: async () => {
        throw new Error('Geoblock.open does not fetch');
      },
    });
    gate.verdict = { closeOnly: false, reason: 'geoblock liberado' };
    return gate;
  }

  allowsNewOrders(): boolean {
    if (this.tradingMode === 'paper') return true;
    return !this.verdict.closeOnly;
  }

  reason(): string {
    return this.verdict.reason;
  }

  /** First check now, then every 6 hours. Safe to call once. */
  start(): void {
    if (this.timer) return;
    void this.refresh();
    this.timer = setInterval(() => {
      void this.refresh();
    }, GEOBLOCK_REFRESH_MS);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  whenReady(): Promise<void> {
    return this.inflight;
  }

  refresh(): Promise<void> {
    const run = this.pull();
    this.inflight = run;
    return run;
  }

  private async pull(): Promise<void> {
    try {
      const response = await this.fetchImpl(GEOBLOCK_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        this.failCheck();
        return;
      }
      const body: unknown = await response.json();
      const parsed = readGeoblock(body);
      if (!parsed) {
        this.failCheck();
        return;
      }
      const listed = matchingBlockedCode(parsed.country, parsed.region, this.blocked);
      const verdict = verdictFrom(parsed.blocked, parsed.country, parsed.region, listed);
      this.verdict = verdict;
      const paperNote = this.tradingMode === 'paper' && verdict.closeOnly;
      this.logLine(
        {
          blocked: parsed.blocked,
          country: parsed.country.trim().toUpperCase(),
          region: parsed.region.trim().toUpperCase(),
          closeOnly: verdict.closeOnly,
          reason: verdict.reason,
          tradingMode: this.tradingMode,
        },
        paperNote
          ? `geoblock: paper nao bloqueia. Motivo real: ${verdict.reason}`
          : verdict.closeOnly
            ? 'geoblock: novas ordens bloqueadas'
            : 'geoblock: novas ordens permitidas',
      );
    } catch {
      this.failCheck();
    }
  }

  private failCheck(): void {
    this.verdict = { closeOnly: true, reason: 'consulta geoblock falhou' };
    this.logLine(
      { closeOnly: true, reason: this.verdict.reason },
      'geoblock: consulta falhou, novas ordens bloqueadas',
    );
  }
}

function readGeoblock(body: unknown): { blocked: boolean; country: string; region: string } | null {
  if (!body || typeof body !== 'object') return null;
  const row = body as Record<string, unknown>;
  if (typeof row.blocked !== 'boolean') return null;
  return {
    blocked: row.blocked,
    country: typeof row.country === 'string' ? row.country : '',
    region: typeof row.region === 'string' ? row.region : '',
  };
}

export function verdictFrom(
  httpBlocked: boolean,
  country: string,
  region: string,
  listed: string | null,
): GeoblockVerdict {
  if (!httpBlocked && !listed) {
    return { closeOnly: false, reason: 'geoblock liberado' };
  }
  const where = [country.trim().toUpperCase(), region.trim().toUpperCase()].filter(Boolean).join('/');
  const place = where ? ` (${where})` : '';
  const parts: string[] = [];
  if (httpBlocked) parts.push('API geoblock blocked=true');
  if (listed) parts.push(`jurisdição ${listed} está em BLOCKED_COUNTRIES`);
  return { closeOnly: true, reason: `${parts.join('; ')}${place}` };
}
