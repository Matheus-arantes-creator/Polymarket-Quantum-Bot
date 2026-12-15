import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createElement } from "react";

export type MarketGroup = "cripto" | "politica" | "esportes" | "clima" | "outros";

export interface CardMarket {
  slug: string;
  title: string;
  source: string;
  original: boolean;
  image: string;
  yes: number;
  no: number;
  volume: number;
  end: string;
  tokenYes: string;
  tokenNo: string;
  bid: number | null;
  ask: number | null;
  category: MarketGroup;
}

export interface LiveState {
  cards: CardMarket[];
  at: number;
  flash: Record<string, "up" | "down">;
}

const EMPTY: LiveState = { cards: [], at: 0, flash: {} };
const BOARD_KEY = "tradyn-board-v1";
const LiveContext = createContext<LiveState>(EMPTY);

function storedBoard(): CardMarket[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(BOARD_KEY) ?? "") as CardMarket[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((card) => card && typeof card.slug === "string" && typeof card.title === "string" && card.volume > 0 && card.yes >= 0 && card.yes <= 1);
  } catch {
    return [];
  }
}

const EASY: [RegExp, string][] = [
  [/bitcoin up or down/i, "Bitcoin sobe ou desce"],
  [/ethereum up or down/i, "Ethereum sobe ou desce"],
  [/solana up or down/i, "Solana sobe ou desce"],
];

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

function eventsOf(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) return payload as Record<string, unknown>[];
  if (payload && typeof payload === "object") {
    const bag = payload as { events?: unknown; data?: unknown };
    if (Array.isArray(bag.events)) return bag.events as Record<string, unknown>[];
    if (Array.isArray(bag.data)) return bag.data as Record<string, unknown>[];
  }
  return [];
}

function clock24(text: string): string {
  return text
    .replace(/(\d{1,2}):(\d{2})\s*pm/gi, (_, hour: string, minute: string) => `${Number(hour) % 12 + 12}:${minute}`)
    .replace(/(\d{1,2}):(\d{2})\s*am/gi, (_, hour: string, minute: string) => `${String(Number(hour) % 12).padStart(2, "0")}:${minute}`);
}

export function portuguese(title: string): string {
  let text = title.replace(/[↓↑]/g, "").replace(/\s+/g, " ").trim();
  const rules: [RegExp, string][] = [
    [/no change/gi, "sem mudança"],
    [/bitcoin above ___ on december (\d+)\??/i, "Bitcoin acima de ___ em $1 de dezembro?"],
    [/what price will bitcoin hit december (\d+)\s*[-–]\s*(\d+)\??/i, "Que preço o Bitcoin alcança de $1 a $2 de dezembro?"],
    [/what price will bitcoin hit on december (\d+)\??/i, "Que preço o Bitcoin alcança em $1 de dezembro?"],
    [/what price will ethereum hit on december (\d+)\??/i, "Que preço o Ethereum alcança em $1 de dezembro?"],
    [/what price will solana hit on december (\d+)\??/i, "Que preço o Solana alcança em $1 de dezembro?"],
    [/what price will (.+?) hit on december (\d+)\??/i, "Que preço o $1 alcança em $2 de dezembro?"],
    [/elon musk # tweets/i, "Posts do Elon Musk no X,"],
    [/december (\d+)\s*[-–]\s*december (\d+), (\d{4})\??/i, "$1 a $2 de dezembro de $3"],
    [/what price will bitcoin hit in december\??/i, "Que preço o Bitcoin alcança em dezembro?"],
    [/what price will ethereum hit in december\??/i, "Que preço o Ethereum alcança em dezembro?"],
    [/what price will bitcoin hit in (\d{4})\??/i, "Que preço o Bitcoin alcança em $1?"],
    [/what price will ethereum hit in (\d{4})\??/i, "Que preço o Ethereum alcança em $1?"],
    [/what price will solana hit in (\d{4})\??/i, "Que preço o Solana alcança em $1?"],
    [/fed decision in january\??/i, "Decisão do Fed em janeiro?"],
    [/presidential election winner (\d{4})/i, "Vencedor da eleição presidencial de $1"],
    [/next french presidential election/i, "Próxima eleição presidencial da França"],
    [/highest grossing movie in (\d{4})\??/i, "Filme de maior bilheteria em $1?"],
    [/democratic presidential nominee (\d{4})/i, "Indicado democrata à presidência em $1"],
    [/republican presidential nominee (\d{4})/i, "Indicado republicano à presidência em $1"],
    [/nba:\s*(\d{4})\s*champion/i, "NBA: campeão de $1"],
    [/(\d{4})\s+nba champion/i, "Campeão da NBA de $1"],
    [/nba champion (\d{4})/i, "Campeão da NBA de $1"],
    [/venezuela leader end of (\d{4})\??/i, "Líder da Venezuela no fim de $1?"],
    [/which ai companies default before (\d{4})\??/i, "Quais empresas de IA ficam inadimplentes antes de $1?"],
    [/h100 average rental price in january (\d{4})\??/i, "Preço médio de aluguel da H100 em janeiro de $1?"],
    [/wti crude oil \(wti\) closes above ___ on december (\d+)\??/i, "Petróleo WTI fecha acima de ___ em $1 de dezembro?"],
    [/counter-strike:\s*(.+?)\s+vs\.?\s+(.+?)\s+\(bo3\)\s*-\s*(.+)/i, "Counter-Strike: $1 contra $2 (melhor de 3), $3"],
    [/gold \(xauusd\)/i, "Ouro (XAUUSD)"],
    [/bitcoin up or down/i, "Bitcoin sobe ou desce"],
    [/ethereum up or down/i, "Ethereum sobe ou desce"],
    [/solana up or down/i, "Solana sobe ou desce"],
    [/(\d+)\s*bps increase/i, "alta de $1 pontos-base"],
    [/(\d+)\s*bps decrease/i, "corte de $1 pontos-base"],
    [/\bvs\.?\b/gi, "contra"],
    [/\bo\/u\b/gi, "total"],
    [/up or down/gi, "sobe ou desce"],
    [/match winner/gi, "vencedor da partida"],
    [/finals playoffs/gi, "finais"],
    [/\bplayoffs\b/gi, "finais"],
    [/\bchampion\b/gi, "campeão"],
    [/\bon december (\d+)\b/gi, "em $1 de dezembro"],
    [/\bin january (\d{4})\b/gi, "em janeiro de $1"],
    [/\bin january\b/gi, "em janeiro"],
    [/\s*-\s*december (\d+)\b/gi, ", $1 de dezembro"],
    [/\bdecember (\d+)\b/gi, "$1 de dezembro"],
    [/\babove\b/gi, "acima de"],
    [/\bbelow\b/gi, "abaixo de"],
  ];
  for (const [pattern, value] of rules) text = text.replace(pattern, value);
  return clock24(text);
}

function translate(title: string): { title: string; original: boolean } {
  for (const [pattern, label] of EASY) {
    if (!pattern.test(title)) continue;
    const rest = title.replace(pattern, "").replace(/^[\s,:.-]+/, "").trim();
    return { title: rest ? `${label}, ${rest}` : label, original: false };
  }
  return { title, original: /[A-Za-z]/.test(title) };
}

function categoryOf(title: string, slug: string): MarketGroup {
  const blob = `${title} ${slug}`.toLowerCase();
  if (/up or down|updown|bitcoin|ethereum|solana|btc|eth|sol/.test(blob)) return "cripto";
  if (/temperature|weather|clima/.test(blob)) return "clima";
  if (/election|president|trump|senate|politic/.test(blob)) return "politica";
  if (/vs\.|fc\b|nba|nfl|soccer|premier|ufc|tennis/.test(blob)) return "esportes";
  return "outros";
}

function sideOf(market: Record<string, unknown>): { yes: number; no: number; tokenYes: string; tokenNo: string; label: string } | null {
  const names = asList(market.outcomes).map((item) => String(item).toLowerCase());
  const prices = asList(market.outcomePrices).map((item) => asNumber(item));
  let yesAt = names.findIndex((name) => name === "yes" || name === "up");
  if (yesAt < 0) yesAt = 0;
  const noAt = yesAt === 0 ? 1 : 0;
  const yes = prices[yesAt];
  const no = prices[noAt];
  if (yes == null || yes < 0 || yes > 1) return null;
  const tokens = tokenList(market.clobTokenIds);
  const label = typeof market.groupItemTitle === "string" ? market.groupItemTitle.trim() : "";
  return {
    yes,
    no: no != null && no >= 0 && no <= 1 ? no : Math.min(1, Math.max(0, 1 - yes)),
    tokenYes: tokens[yesAt] ?? "",
    tokenNo: tokens[noAt] ?? "",
    label,
  };
}

function pinElonBand(
  slug: string,
  title: string,
  markets: Record<string, unknown>[],
): { market: Record<string, unknown>; side: NonNullable<ReturnType<typeof sideOf>> } | null {
  if (!/elon-musk/i.test(slug) || !/tweet|post/i.test(`${slug} ${title}`)) return null;
  const market = markets.find((item) => /280\s*-\s*299/.test(String(item.groupItemTitle ?? "")));
  if (!market) return null;
  const side = sideOf(market);
  if (!side || side.yes < 0 || side.yes > 1) return null;
  return { market, side };
}

function oneEvent(event: Record<string, unknown>): CardMarket | null {
  const slug = typeof event.slug === "string" ? event.slug : "";
  const rawTitle = typeof event.title === "string" ? event.title.trim() : "";
  if (!slug || !rawTitle) return null;
  const markets = Array.isArray(event.markets) ? (event.markets as Record<string, unknown>[]) : [];
  const pinned = pinElonBand(slug, rawTitle, markets);
  let chosen: { market: Record<string, unknown>; side: NonNullable<ReturnType<typeof sideOf>> } | null = pinned;
  for (const market of markets) {
    if (pinned) break;
    const side = sideOf(market);
    if (!side) continue;
    const readable = side.yes >= 0.05 && side.yes <= 0.95;
    const rank = (readable ? 2 : 0) + side.yes;
    const prev = chosen ? (chosen.side.yes >= 0.05 && chosen.side.yes <= 0.95 ? 2 : 0) + chosen.side.yes : -1;
    if (rank > prev) chosen = { market, side };
  }
  if (!chosen) return null;
  const { market, side } = chosen;
  const volume =
    asNumber(event.volume24hr) ??
    asNumber(market.volume24hr) ??
    asNumber(event.volume) ??
    asNumber(market.volumeNum) ??
    asNumber(market.volume) ??
    0;
  if (volume <= 0) return null;
  if (!pinned && (side.yes < 0.02 || side.yes > 0.98)) return null;
  const end = typeof market.endDate === "string" ? market.endDate : typeof event.endDate === "string" ? event.endDate : "";
  const image =
    (typeof event.image === "string" && event.image) ||
    (typeof event.icon === "string" && event.icon) ||
    (typeof market.image === "string" && market.image) ||
    (typeof market.icon === "string" && market.icon) ||
    "";
  const outcome = side.label.replace(/[↓↑]/g, "").trim();
  const eventKey = rawTitle.toLowerCase().slice(0, 18);
  const extra = outcome && !/^(yes|no|up|down)$/i.test(outcome) && outcome.length <= 42 && !outcome.toLowerCase().includes(eventKey)
    ? outcome
    : "";
  const source = (extra ? `${rawTitle}: ${extra}` : rawTitle).replace(/[↓↑]/g, "").replace(/\s+/g, " ").trim();
  const named = translate(source);
  return {
    slug,
    source,
    title: named.title,
    original: named.original,
    image,
    yes: side.yes,
    no: side.no,
    volume,
    end,
    tokenYes: side.tokenYes,
    tokenNo: side.tokenNo,
    bid: asNumber(market.bestBid),
    ask: asNumber(market.bestAsk),
    category: categoryOf(rawTitle, slug),
  };
}

function tokenList(value: unknown): string[] {
  if (typeof value === "string") return value.match(/\d{8,120}/g) ?? [];
  if (Array.isArray(value)) return value.flatMap((item) => tokenList(item));
  return [];
}

export async function loadBoard(fetchFn: typeof fetch): Promise<CardMarket[]> {
  try {
    const response = await fetchFn("/api/leitura.php");
    if (!response.ok) return [];
    const payload = (await response.json()) as unknown;
    const bySlug = new Map<string, CardMarket>();
    for (const event of eventsOf(payload)) {
      const card = oneEvent(event);
      if (!card) continue;
      const prev = bySlug.get(card.slug);
      if (!prev || card.volume > prev.volume) bySlug.set(card.slug, card);
    }
    return [...bySlug.values()].sort((a, b) => b.volume - a.volume);
  } catch {
    return [];
  }
}

export function pickHome(cards: CardMarket[]): CardMarket[] {
  const crypto = cards.filter((card) => card.category === "cripto").slice(0, 3);
  const rest = cards.filter((card) => card.category !== "cripto").slice(0, 3);
  const mix = [...crypto, ...rest];
  for (const card of cards) {
    if (mix.length >= 6) break;
    if (!mix.some((item) => item.slug === card.slug)) mix.push(card);
  }
  return mix.slice(0, 6);
}

export function featuredOf(cards: CardMarket[]): CardMarket | null {
  return cards[0] ?? null;
}

export function readLines(cards: CardMarket[], now = Date.now()): string[] {
  const lines: string[] = [];
  for (const card of cards) {
    if (card.category !== "cripto") continue;
    const sum = card.yes + card.no;
    lines.push(
      `Dutch Book: ${card.title}, SIM ${dec(card.yes)} + NÃO ${dec(card.no)} = ${dec(sum)}. ${sum < 0.995 ? "Soma abaixo de 1." : "Sem margem."} Aguardando.`,
    );
    if (lines.length >= 4) break;
  }
  const soon = cards.filter((card) => {
    const ms = new Date(card.end).getTime() - now;
    return ms > 0 && ms < 72 * 3600 * 1000 && Math.max(card.yes, card.no) >= 0.9;
  });
  if (soon.length > 0) {
    lines.push(`Reta Final: ${soon.length} mercados fecham em menos de 72 h com favorito acima de 90¢.`);
  }
  for (const card of cards) {
    if (card.bid == null || card.ask == null || card.ask <= card.bid) continue;
    const gap = Math.round((card.ask - card.bid) * 100);
    if (gap <= 0 || gap > 15) continue;
    lines.push(`Maker Spread: ${card.title}, diferença de compra e venda de ${gap}¢.`);
    if (lines.length >= 8) break;
  }
  return lines.slice(0, 8);
}

export function dec(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

export function cents(value: number): string {
  return `${Math.round(value * 100)}¢`;
}

export function percent(value: number): string {
  return `${new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(value * 100)}%`;
}

export function volumeLabel(value: number): string {
  return `${new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 }).format(value)} USDC`;
}

export function endsIn(iso: string, now: number): string {
  const ms = new Date(iso).getTime() - now;
  if (!iso || !Number.isFinite(ms) || ms <= 0) return "encerrando";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} dias`;
}

export function usd(amount: number): string {
  return `US$ ${new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}

const historyCache = new Map<string, { at: number; points: { time: number; value: number }[] }>();

export async function loadHistory(token: string, interval: string): Promise<{ time: number; value: number }[]> {
  if (!/^\d{8,120}$/.test(token)) return [];
  const key = `${token}:${interval}`;
  const hit = historyCache.get(key);
  if (hit && Date.now() - hit.at < 60000) return hit.points;
  try {
    const response = await fetch(`/api/historico.php?token=${encodeURIComponent(token)}&intervalo=${encodeURIComponent(interval)}`);
    if (!response.ok) return hit?.points ?? [];
    const data = (await response.json()) as { history?: { t?: number; p?: number }[] };
    const points = (data.history ?? [])
      .map((row) => ({ time: Number(row.t), value: Number(row.p) * 100 }))
      .filter((row) => Number.isFinite(row.time) && Number.isFinite(row.value));
    if (points.length === 0) return hit?.points ?? [];
    historyCache.set(key, { at: Date.now(), points });
    return points;
  } catch {
    return hit?.points ?? [];
  }
}

export function useLive(): LiveState {
  return useContext(LiveContext);
}

export function LiveProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LiveState>(() => ({ ...EMPTY, cards: storedBoard() }));
  const prev = useRef(new Map<string, number>());

  useEffect(() => {
    let stop = false;
    async function pull() {
      const next = await loadBoard(fetch);
      if (stop || next.length === 0) return;
      try {
        localStorage.setItem(BOARD_KEY, JSON.stringify(next));
      } catch {
        /* o quadro segue na memória */
      }
      const flash: Record<string, "up" | "down"> = {};
      for (const card of next) {
        const before = prev.current.get(card.slug);
        if (before != null && Math.abs(card.yes - before) > 0.001) {
          flash[card.slug] = card.yes > before ? "up" : "down";
        }
        prev.current.set(card.slug, card.yes);
      }
      setState({ cards: next, at: Date.now(), flash });
      if (Object.keys(flash).length > 0) {
        window.setTimeout(() => {
          if (!stop) setState((current) => ({ ...current, flash: {} }));
        }, 600);
      }
    }
    void pull();
    const timer = window.setInterval(() => { void pull(); }, 5000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const tokens = state.cards.flatMap((card) => [card.tokenYes, card.tokenNo]).filter((token) => /^\d{8,}$/.test(token)).slice(0, 24);
    if (tokens.length === 0) return;
    let ws: WebSocket | null = null;
    try {
      ws = new WebSocket("wss://ws-subscriptions-clob.polymarket.com/ws/market");
    } catch {
      return;
    }
    const socket = ws;
    socket.onopen = () => {
      socket.send(JSON.stringify({ assets_ids: tokens, type: "market" }));
    };
    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(String(event.data)) as { asset_id?: string; price?: string | number; price_changes?: { asset_id?: string; price?: string | number }[] };
        const changes = data.price_changes ?? (data.asset_id ? [data] : []);
        if (changes.length === 0) return;
        setState((current) => {
          let changed = false;
          const flash = { ...current.flash };
          const cards = current.cards.map((card) => {
            let next = card;
            for (const change of changes) {
              const price = asNumber(change.price);
              if (price == null || price < 0 || price > 1) continue;
              if (change.asset_id === card.tokenYes && Math.abs(price - card.yes) > 0.001) {
                flash[card.slug] = price > card.yes ? "up" : "down";
                next = { ...next, yes: price, no: Math.min(1, Math.max(0, 1 - price)) };
                changed = true;
              }
            }
            return next;
          });
          return changed ? { ...current, cards, at: Date.now(), flash } : current;
        });
      } catch {
        /* mensagem fora do formato */
      }
    };
    socket.onerror = () => {
      socket.close();
    };
    return () => {
      socket.close();
    };
  }, [state.cards.map((card) => card.tokenYes).join("|")]);

  return createElement(LiveContext.Provider, { value: state }, children);
}
