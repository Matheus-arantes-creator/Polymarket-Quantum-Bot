import { BOTS } from "../config/bots";
import type { EngineResult, Order, Position } from "../engine";

export interface Point {
  t: number;
  v: number;
}

export interface DeskOrder {
  market: string;
  side: string;
  price: number;
  size: number;
  at: string | null;
  href: string | null;
  bot: string | null;
}

export interface RobotLedger {
  id: string;
  orders: number;
  closed: number;
  wins: number;
  result: number | null;
  volume: number;
  open: number;
  lastAt: string | null;
  lastText: string | null;
  series: Point[];
}

export interface DeskLedger {
  ready: boolean;
  lived: boolean;
  value: number | null;
  day: number | null;
  total: number | null;
  openPositions: number | null;
  ordersToday: number | null;
  series: Point[];
  orders: DeskOrder[];
  robots: RobotLedger[];
}

const CATALOG = new Set(BOTS.map((bot) => bot.id));

export function todaySeries(value: number, now = Date.now()): Point[] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  let open = Math.floor(start.getTime() / 1000);
  let close = Math.floor(now / 1000);
  if (close <= open) close = open + 60;
  return [
    { t: open, v: value },
    { t: close, v: value },
  ];
}

function blankRobot(id: string, result: number | null, series: Point[]): RobotLedger {
  return {
    id,
    orders: 0,
    closed: 0,
    wins: 0,
    result,
    volume: 0,
    open: 0,
    lastAt: null,
    lastText: null,
    series,
  };
}

export function emptyLedger(): DeskLedger {
  return {
    ready: true,
    lived: false,
    value: 0,
    day: 0,
    total: 0,
    openPositions: 0,
    ordersToday: 0,
    series: [],
    orders: [],
    robots: BOTS.map((bot) => blankRobot(bot.id, 0, [])),
  };
}

export function unreadLedger(): DeskLedger {
  return {
    ready: false,
    lived: false,
    value: null,
    day: null,
    total: null,
    openPositions: null,
    ordersToday: null,
    series: [],
    orders: [],
    robots: BOTS.map((bot) => blankRobot(bot.id, null, [])),
  };
}

function finite(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function cleanMarket(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text.length < 2 || text.length > 180) return null;
  if (/^0x[a-fA-F0-9]{8,}$/.test(text)) return null;
  if (/^\d{8,}$/.test(text)) return null;
  return text;
}

function cleanHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return /^https:\/\/(www\.)?polymarket\.com\//.test(value) ? value : null;
}

function cleanAt(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  if (typeof value === "string" && value.trim() && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return null;
}

function countToday(orders: DeskOrder[], now: number): number | null {
  if (orders.length === 0) return 0;
  if (orders.some((order) => !order.at || Number.isNaN(Date.parse(order.at)))) return null;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return orders.filter((order) => Date.parse(order.at as string) >= start.getTime()).length;
}

function readActivity(row: unknown): DeskOrder | null {
  if (!row || typeof row !== "object") return null;
  const rec = row as Record<string, unknown>;
  const market = cleanMarket(rec.market) ?? cleanMarket(rec.title);
  const side = typeof rec.side === "string" && rec.side.trim()
    ? rec.side.trim()
    : typeof rec.outcome === "string" ? rec.outcome.trim() : "";
  const price = finite(rec.price);
  if (!market || !side || price == null) return null;
  const size = finite(rec.size) ?? finite(rec.shares) ?? 0;
  return {
    market,
    side,
    price,
    size,
    at: cleanAt(rec.at) ?? cleanAt(rec.timestamp) ?? cleanAt(rec.time),
    href: cleanHref(rec.url) ?? cleanHref(rec.link),
    bot: null,
  };
}

export function ledgerFromCarteira(data: unknown, now = Date.now()): DeskLedger {
  if (!data || typeof data !== "object" || (data as { ok?: unknown }).ok !== true) return unreadLedger();
  const bag = data as { value?: unknown; positions?: unknown; activity?: unknown };
  const value = finite(bag.value);
  if (value == null) return unreadLedger();
  const positions = Array.isArray(bag.positions) ? bag.positions : null;
  const activity = Array.isArray(bag.activity) ? bag.activity : null;
  const orders = (activity ?? []).map(readActivity).filter((row): row is DeskOrder => row != null).slice(0, 50);
  const ordersToday = activity ? countToday(orders, now) : null;
  let total: number | null = null;
  if (positions) {
    if (positions.length === 0) total = 0;
    else {
      let sum = 0;
      let complete = true;
      for (const row of positions) {
        if (!row || typeof row !== "object") {
          complete = false;
          break;
        }
        const rec = row as Record<string, unknown>;
        const cash = finite(rec.cashPnl);
        const realized = finite(rec.realizedPnl);
        if (!("cashPnl" in rec) && !("realizedPnl" in rec)) {
          complete = false;
          break;
        }
        if (("cashPnl" in rec && cash == null) || ("realizedPnl" in rec && rec.realizedPnl != null && realized == null)) {
          complete = false;
          break;
        }
        sum += (cash ?? 0) + (realized ?? 0);
      }
      total = complete ? sum : null;
    }
  }
  const quiet = value === 0 && positions != null && positions.length === 0 && orders.length === 0;
  const lived = value !== 0 || (positions != null && positions.length > 0) || orders.length > 0;
  return {
    ready: true,
    lived,
    value,
    day: ordersToday === 0 ? 0 : null,
    total,
    openPositions: positions ? positions.length : null,
    ordersToday,
    series: lived ? todaySeries(value, now) : [],
    orders,
    robots: BOTS.map((bot) => blankRobot(bot.id, quiet ? 0 : null, [])),
  };
}

function engineHref(order: Order): string | null {
  return cleanHref(order.url) ?? cleanHref(order.link);
}

function engineOrder(order: Order): DeskOrder | null {
  if (!order.bot || !CATALOG.has(order.bot)) return null;
  if (/paper|simula|amostra|teste/i.test(`${order.market} ${order.side} ${order.status}`)) return null;
  const market = cleanMarket(order.market);
  if (!market || !Number.isFinite(order.price)) return null;
  return {
    market,
    side: order.side,
    price: order.price,
    size: Number.isFinite(order.size) ? order.size : 0,
    at: cleanAt(order.at) ?? cleanAt(order.created_at) ?? cleanAt(order.time),
    href: engineHref(order),
    bot: order.bot,
  };
}

function sameOrder(left: DeskOrder, right: DeskOrder): boolean {
  if (left.market.trim().toLowerCase() !== right.market.trim().toLowerCase()) return false;
  if (left.side.trim().toLowerCase() !== right.side.trim().toLowerCase()) return false;
  if (Math.abs(left.price - right.price) > 0.0001) return false;
  if (!left.at || !right.at) return false;
  const a = Date.parse(left.at);
  const b = Date.parse(right.at);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return Math.abs(a - b) <= 120000;
}

function positionBot(row: Position): string | null {
  return row.bot && CATALOG.has(row.bot) ? row.bot : null;
}

export function mergeEngine(base: DeskLedger, engine: EngineResult | null, now = Date.now()): DeskLedger {
  if (!engine?.ok || engine.data.illustrative || engine.data.mode !== "real") return base;
  const incoming = engine.data.orders.map(engineOrder).filter((row): row is DeskOrder => row != null);
  const kept = base.orders.filter((row) => !incoming.some((order) => sameOrder(row, order)));
  const orders = [...incoming, ...kept].slice(0, 50);
  const opens = new Map<string, number>();
  for (const row of engine.data.positions ?? []) {
    const bot = positionBot(row);
    if (!bot || !Number.isFinite(row.size)) continue;
    opens.set(bot, (opens.get(bot) ?? 0) + row.size);
  }
  const ordersToday = countToday(orders, now);
  const robots = BOTS.map((bot) => {
    const prev = base.robots.find((row) => row.id === bot.id) ?? blankRobot(bot.id, null, []);
    const mine = orders.filter((order) => order.bot === bot.id);
    if (mine.length === 0 && !opens.has(bot.id)) return prev;
    const volume = mine.reduce((sum, order) => sum + (Number.isFinite(order.size) ? order.size * order.price : 0), 0);
    const stamped = mine.filter((order) => order.at).sort((a, b) => Date.parse(a.at as string) - Date.parse(b.at as string));
    const last = stamped.at(-1) ?? null;
    return {
      ...prev,
      orders: mine.length,
      volume,
      open: opens.get(bot.id) ?? 0,
      lastAt: last?.at ?? null,
      lastText: last ? `${last.side} · ${last.market}` : prev.lastText,
      series: prev.series,
    };
  });
  const lived = base.lived || incoming.length > 0 || opens.size > 0;
  const series = lived && base.series.length < 2 && base.value != null ? todaySeries(base.value, now) : base.series;
  return {
    ...base,
    lived,
    series,
    orders,
    ordersToday,
    day: ordersToday === 0 ? 0 : null,
    robots,
  };
}
