/**
 * Mercados Up/Down de BTC, ETH e SOL.
 * 5 e 15 min: slug `{ativo}-updown-{5m|15m}-{unix do início da janela em UTC}`.
 * 1 hora: não usa timestamp. O slug é o nome do ativo, a data e a hora em
 * America/New_York, no formato `{nome}-up-or-down-{mês}-{dia}-{ano}-{hora}{am|pm}-et`.
 * Exemplo: bitcoin-up-or-down-december-14-2026-1pm-et
 * A listagem larga usa tag_slug=up-or-down na Gamma
 * (https://docs.polymarket.com/market-data/overview e GET /markets da Gamma).
 * A janela de 1 hora resolve no fuso Eastern, então o relógio UTC sozinho erra no horário de verão.
 */

export type UpDownAsset = 'btc' | 'eth' | 'sol';
export type UpDownMinutes = 5 | 15 | 60;

const ASSET_NAME: Record<UpDownAsset, string> = {
  btc: 'bitcoin',
  eth: 'ethereum',
  sol: 'solana',
};

const NAME_ASSET: Record<string, UpDownAsset> = {
  bitcoin: 'btc',
  ethereum: 'eth',
  solana: 'sol',
  btc: 'btc',
  eth: 'eth',
  sol: 'sol',
};

const SHORT_SLUG = /^(btc|eth|sol)-updown-(5m|15m)-(\d{9,})$/;
const HOURLY_SLUG =
  /^(bitcoin|ethereum|solana)-up-or-down-([a-z]+)-(\d{1,2})-(\d{4})-(\d{1,2})(am|pm)-et$/;

export interface ParsedSlug {
  asset: UpDownAsset;
  minutes: UpDownMinutes;
  windowStartSec: number | null;
  slug: string;
}

export function windowStartUtc(nowMs: number, minutes: 5 | 15): number {
  const sec = Math.floor(nowMs / 1000);
  const span = minutes * 60;
  return sec - (sec % span);
}

export function shortSlug(asset: UpDownAsset, minutes: 5 | 15, windowStartSec: number): string {
  return `${asset}-updown-${minutes}m-${windowStartSec}`;
}

export function parseShortSlug(slug: string): ParsedSlug | null {
  const match = SHORT_SLUG.exec(slug.trim().toLowerCase());
  if (!match) return null;
  const minutes = match[2] === '5m' ? 5 : 15;
  return {
    asset: match[1] as UpDownAsset,
    minutes,
    windowStartSec: Number(match[3]),
    slug: match[0],
  };
}

function etParts(nowMs: number): { month: string; day: string; year: string; hour: string; ampm: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    hourCycle: 'h12',
  }).formatToParts(new Date(nowMs));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return {
    month: pick('month').toLowerCase(),
    day: pick('day'),
    year: pick('year'),
    hour: pick('hour'),
    ampm: pick('dayPeriod').toLowerCase(),
  };
}

/** Início da hora civil em Eastern, expresso em ms UTC. */
export function hourStartEtMs(nowMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(nowMs));
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? '0';
  const minute = Number(pick('minute'));
  const second = Number(pick('second'));
  return nowMs - (minute * 60 + second) * 1000 - new Date(nowMs).getMilliseconds();
}

export function hourlySlug(asset: UpDownAsset, nowMs: number): string {
  const et = etParts(hourStartEtMs(nowMs));
  return `${ASSET_NAME[asset]}-up-or-down-${et.month}-${et.day}-${et.year}-${et.hour}${et.ampm}-et`;
}

export function parseHourlySlug(slug: string): ParsedSlug | null {
  const match = HOURLY_SLUG.exec(slug.trim().toLowerCase());
  if (!match) return null;
  const asset = NAME_ASSET[match[1]];
  if (!asset) return null;
  return {
    asset,
    minutes: 60,
    windowStartSec: null,
    slug: match[0],
  };
}

export function parseUpDownSlug(slug: string): ParsedSlug | null {
  return parseShortSlug(slug) ?? parseHourlySlug(slug);
}

export interface UpDownWindow {
  asset: UpDownAsset;
  minutes: UpDownMinutes;
  which: 'current' | 'next';
  slug: string;
}

export function upDownWindows(asset: UpDownAsset, minutes: UpDownMinutes, nowMs: number): UpDownWindow[] {
  if (minutes === 60) {
    const start = hourStartEtMs(nowMs);
    return [
      { asset, minutes, which: 'current', slug: hourlySlug(asset, start) },
      { asset, minutes, which: 'next', slug: hourlySlug(asset, start + 3_600_000) },
    ];
  }
  const current = windowStartUtc(nowMs, minutes);
  const span = minutes * 60;
  return [
    { asset, minutes, which: 'current', slug: shortSlug(asset, minutes, current) },
    { asset, minutes, which: 'next', slug: shortSlug(asset, minutes, current + span) },
  ];
}

export interface GammaMarketHit {
  slug: string;
  id?: string;
  conditionId?: string;
  question?: string;
  closed?: boolean;
}

type FetchLike = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/**
 * Cache de 15 s por slug. A descoberta pede o slug exato da janela atual e da próxima.
 * Não ordena a lista da Gamma por data: a exchange cria a janela com antecedência.
 */
export class UpDownDiscovery {
  private readonly cache = new Map<string, { at: number; hit: GammaMarketHit | null }>();

  constructor(
    private readonly fetchImpl: FetchLike,
    private readonly gammaHost = 'https://gamma-api.polymarket.com',
    private readonly ttlMs = 15_000,
  ) {}

  async lookup(slug: string, nowMs: number): Promise<GammaMarketHit | null> {
    const cached = this.cache.get(slug);
    if (cached && nowMs - cached.at < this.ttlMs) return cached.hit;
    const url = `${this.gammaHost}/markets?slug=${encodeURIComponent(slug)}`;
    const response = await this.fetchImpl(url);
    let hit: GammaMarketHit | null = null;
    if (response.ok) {
      const body = await response.json();
      hit = firstMarket(body, slug);
    }
    this.cache.set(slug, { at: nowMs, hit });
    return hit;
  }

  cacheSize(): number {
    return this.cache.size;
  }
}

function firstMarket(body: unknown, slug: string): GammaMarketHit | null {
  const list = Array.isArray(body) ? body : [];
  const row = list[0];
  if (!row || typeof row !== 'object') return null;
  const item = row as Record<string, unknown>;
  return {
    slug: typeof item.slug === 'string' ? item.slug : slug,
    id: typeof item.id === 'string' ? item.id : undefined,
    conditionId: typeof item.conditionId === 'string' ? item.conditionId : undefined,
    question: typeof item.question === 'string' ? item.question : undefined,
    closed: Boolean(item.closed),
  };
}
