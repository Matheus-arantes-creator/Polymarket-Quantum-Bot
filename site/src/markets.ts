/**
 * Mercados Up/Down de BTC, ETH e SOL.
 *
 * Conferido na Gamma em 2026-12-14:
 * - 5m e 15m no feed `tag_slug=up-or-down`: `btc-updown-5m-{epoch}`,
 *   `eth-updown-15m-{epoch}`, `sol-updown-5m-{epoch}`. O epoch é o início
 *   da janela em Unix UTC e cai na fronteira de 300s ou 900s.
 * - 1 hora, lookup direto (o feed de 60 mais novos enche de 5m/15m de
 *   muitos ativos e quase não traz a hora): `btc-updown-1h-1797336000`,
 *   `eth-updown-1h-1797336000`, `sol-updown-1h-1797336000`.
 *   Séries: `btc-up-or-down-hourly`, `eth-up-or-down-hourly`,
 *   `solana-up-or-down-hourly`.
 * - O slug antigo `bitcoin-up-or-down-...-7am-et` é mercado fechado de 2025.
 *   Não entra no filtro.
 *
 * `outcomePrices` e `outcomes` chegam como string JSON ou como array.
 */

export const GAMMA_LIST =
  "https://gamma-api.polymarket.com/events?active=true&closed=false&tag_slug=up-or-down&order=startDate&ascending=false&limit=60";

const SLUG_RE = /^(btc|eth|sol)-updown-(5m|15m|1h)-(\d+)$/i;

export type WindowId = "5m" | "15m" | "1h";
export type AssetId = "BTC" | "ETH" | "SOL";
export type MarketSource = "live" | "cache" | "illustrative";

export interface LiveMarket {
  slug: string;
  asset: AssetId;
  window: WindowId;
  title: string;
  up: number | null;
  down: number | null;
  bestBid: number | null;
  bestAsk: number | null;
  liquidity: number | null;
  volume: number | null;
  yesToken: string;
  endDate: string;
  startEpoch: number;
  href: string;
}

export interface TapeQuote {
  id: string;
  question: string;
  yes: number | null;
  href: string;
}

export interface MarketLoad {
  source: MarketSource;
  markets: LiveMarket[];
  fetchedAt: number;
}

interface GammaMarket {
  outcomes?: unknown;
  outcomePrices?: unknown;
  bestBid?: unknown;
  bestAsk?: unknown;
  liquidity?: unknown;
  liquidityNum?: unknown;
  volume?: unknown;
  volumeNum?: unknown;
  clobTokenIds?: unknown;
}

interface GammaEvent {
  slug?: unknown;
  title?: unknown;
  endDate?: unknown;
  liquidity?: unknown;
  volume?: unknown;
  markets?: GammaMarket[];
}

const ASSET: Record<string, AssetId> = { btc: "BTC", eth: "ETH", sol: "SOL" };

export function currentSlugs(nowSec: number): string[] {
  const cut = (step: number) => nowSec - (nowSec % step);
  const out: string[] = [];
  for (const asset of ["btc", "eth", "sol"]) {
    out.push(`${asset}-updown-5m-${cut(300)}`);
    out.push(`${asset}-updown-15m-${cut(900)}`);
    out.push(`${asset}-updown-1h-${cut(3600)}`);
  }
  return out;
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function eventsOf(payload: unknown): GammaEvent[] {
  if (Array.isArray(payload)) return payload as GammaEvent[];
  if (payload && typeof payload === "object") {
    const bag = payload as { events?: unknown; data?: unknown };
    if (Array.isArray(bag.events)) return bag.events as GammaEvent[];
    if (Array.isArray(bag.data)) return bag.data as GammaEvent[];
  }
  return [];
}

export function parseEvents(payload: unknown): LiveMarket[] {
  const out: LiveMarket[] = [];
  const seen = new Set<string>();
  for (const event of eventsOf(payload)) {
    const slug = typeof event.slug === "string" ? event.slug : "";
    const match = SLUG_RE.exec(slug);
    if (!match || seen.has(slug.toLowerCase())) continue;
    const asset = ASSET[match[1].toLowerCase()];
    const window = match[2].toLowerCase() as WindowId;
    const startEpoch = Number(match[3]);
    if (!asset || !Number.isFinite(startEpoch)) continue;
    const market = event.markets?.[0];
    const names = asList(market?.outcomes).map((item) => String(item).toLowerCase());
    const prices = asList(market?.outcomePrices).map((item) => asNumber(item));
    let up = prices[0] ?? null;
    let down = prices[1] ?? null;
    const upAt = names.findIndex((name) => name === "up" || name === "yes");
    const downAt = names.findIndex((name) => name === "down" || name === "no");
    if (upAt >= 0) up = prices[upAt] ?? null;
    if (downAt >= 0) down = prices[downAt] ?? null;
    const endDate = typeof event.endDate === "string" ? event.endDate : "";
    if (!endDate) continue;
    const tokens = asList(market?.clobTokenIds).map((item) => String(item));
    const yesAt = upAt >= 0 ? upAt : 0;
    seen.add(slug.toLowerCase());
    out.push({
      slug,
      asset,
      window,
      title: typeof event.title === "string" ? event.title : slug,
      up,
      down,
      bestBid: asNumber(market?.bestBid),
      bestAsk: asNumber(market?.bestAsk),
      liquidity: asNumber(market?.liquidityNum) ?? asNumber(market?.liquidity) ?? asNumber(event.liquidity),
      volume: asNumber(market?.volumeNum) ?? asNumber(market?.volume) ?? asNumber(event.volume),
      yesToken: tokens[yesAt] ?? "",
      endDate,
      startEpoch,
      href: `https://polymarket.com/event/${slug}`,
    });
  }
  return out;
}

function illustrative(nowMs: number): LiveMarket[] {
  const nowSec = Math.floor(nowMs / 1000);
  const row = (asset: AssetId, window: WindowId, seconds: number): LiveMarket => ({
    slug: `ilustrativo-${asset.toLowerCase()}-${window}`,
    asset,
    window,
    title: "",
    up: 0.5,
    down: 0.5,
    bestBid: 0.49,
    bestAsk: 0.51,
    liquidity: 1000,
    volume: 1000,
    yesToken: "",
    endDate: new Date(nowMs + seconds * 1000).toISOString(),
    startEpoch: nowSec,
    href: "",
  });
  return [row("BTC", "5m", 180), row("ETH", "15m", 600), row("SOL", "1h", 2400)];
}

function sortMarkets(markets: LiveMarket[], nowSec: number): LiveMarket[] {
  return [...markets].sort((a, b) => {
    const aLive = a.startEpoch <= nowSec && new Date(a.endDate).getTime() > nowSec * 1000;
    const bLive = b.startEpoch <= nowSec && new Date(b.endDate).getTime() > nowSec * 1000;
    if (aLive !== bLive) return aLive ? -1 : 1;
    return new Date(a.endDate).getTime() - new Date(b.endDate).getTime();
  });
}

async function readJson(fetchFn: typeof fetch, url: string): Promise<unknown | null> {
  try {
    const response = await fetchFn(url);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

export async function loadMarkets(
  fetchFn: typeof fetch,
  nowMs = Date.now(),
): Promise<MarketLoad> {
  const nowSec = Math.floor(nowMs / 1000);
  const list = await readJson(fetchFn, GAMMA_LIST);
  if (list) {
    const extra = await Promise.all(
      currentSlugs(nowSec).map((slug) =>
        readJson(fetchFn, `https://gamma-api.polymarket.com/events?slug=${slug}`),
      ),
    );
    const merged = [list, ...extra.filter((item) => item != null)];
    const markets = sortMarkets(merged.flatMap((item) => parseEvents(item)), nowSec).slice(0, 18);
    if (markets.length > 0) {
      return { source: "live", markets, fetchedAt: nowMs };
    }
  }

  const cached = await readJson(fetchFn, "/api/markets.php");
  if (cached) {
    const markets = sortMarkets(parseEvents(cached), nowSec).slice(0, 18);
    if (markets.length > 0) {
      return { source: "cache", markets, fetchedAt: nowMs };
    }
  }

  return { source: "illustrative", markets: illustrative(nowMs), fetchedAt: nowMs };
}

export const TAPE_LIST =
  "https://gamma-api.polymarket.com/events?active=true&closed=false&order=volume24hr&ascending=false&limit=16";

export function parseTape(payload: unknown): TapeQuote[] {
  const out: TapeQuote[] = [];
  for (const event of eventsOf(payload)) {
    const title = typeof event.title === "string" ? event.title.trim() : "";
    const slug = typeof event.slug === "string" ? event.slug : "";
    if (!title || !slug) continue;
    const market = event.markets?.[0];
    const names = asList(market?.outcomes).map((item) => String(item).toLowerCase());
    const prices = asList(market?.outcomePrices).map((item) => asNumber(item));
    let yesAt = names.findIndex((name) => name === "yes" || name === "up");
    if (yesAt < 0) yesAt = 0;
    const question = title.length > 72 ? `${title.slice(0, 69)}...` : title;
    out.push({
      id: slug,
      question,
      yes: prices[yesAt] ?? null,
      href: `https://polymarket.com/event/${slug}`,
    });
    if (out.length >= 12) break;
  }
  return out;
}

export async function loadTape(fetchFn: typeof fetch): Promise<TapeQuote[]> {
  const payload = await readJson(fetchFn, TAPE_LIST);
  return payload ? parseTape(payload) : [];
}
