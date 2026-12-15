export type EngineMode = "paper" | "real";

export interface BotSettings {
  id: string;
  enabled: boolean;
  preset: "conservador" | "moderado" | "arrojado";
  stop_daily: number | null;
  max_order: number | null;
  max_position: number | null;
}

export interface Position {
  id: string;
  market: string;
  side: string;
  size: number;
  entry: number;
  bot?: string;
}

export interface Order {
  id: string;
  market: string;
  side: string;
  size: number;
  price: number;
  status: string;
  bot?: string;
  at?: string;
  created_at?: string;
  time?: string;
  url?: string;
  link?: string;
}

export interface PnlByBot {
  id: string;
  realized: number;
  open: number;
}

export interface Pnl {
  since: string;
  realized: number;
  open: number;
  by_bot: PnlByBot[];
}

export interface ActivityEntry {
  at: string;
  text: string;
}

export interface EnginePayload {
  mode: EngineMode;
  real_available: boolean;
  real_reason: string | null;
  signer_authorized: boolean;
  bots: BotSettings[];
  positions: Position[];
  orders: Order[];
  pnl: Pnl;
  activity: ActivityEntry[];
  illustrative: boolean;
}

export interface EngineOk {
  ok: true;
  data: EnginePayload;
}

export interface EngineError {
  ok: false;
  disconnected: boolean;
  attemptedAt: string;
}

export type EngineResult = EngineOk | EngineError;

const MOCK_REAL_REASON_PT = "Modo real indisponível na amostra ilustrativa.";

function mockPayload(): EnginePayload {
  return {
    mode: "paper",
    real_available: false,
    real_reason: MOCK_REAL_REASON_PT,
    signer_authorized: false,
    bots: [
      { id: "arbitrage", enabled: false, preset: "conservador", stop_daily: 10, max_order: 2, max_position: 5 },
      { id: "dump_hedge", enabled: false, preset: "conservador", stop_daily: 10, max_order: 2, max_position: 5 },
    ],
    positions: [],
    orders: [],
    pnl: {
      since: new Date(Date.now() - 7 * 86400000).toISOString(),
      realized: 1.23,
      open: -0.45,
      by_bot: [
        { id: "arbitrage", realized: 0.80, open: 0 },
        { id: "dump_hedge", realized: 0.43, open: -0.45 },
      ],
    },
    activity: [
      { at: new Date(Date.now() - 3600000).toISOString(), text: "[amostra] nenhuma ordem real executada" },
    ],
    illustrative: true,
  };
}

export async function engineGet(accessToken: string | null): Promise<EngineResult> {
  if (import.meta.env.VITE_ENGINE_MOCK === "1") {
    return { ok: true, data: mockPayload() };
  }
  const base = import.meta.env.VITE_ENGINE_API_URL;
  if (!base || !accessToken) {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
  try {
    const response = await fetch(`${base}/v1/panel`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) throw new Error("engine");
    const data = (await response.json()) as EnginePayload;
    return { ok: true, data };
  } catch {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
}

export async function enginePostBots(
  accessToken: string,
  bots: BotSettings[],
): Promise<EngineResult> {
  if (import.meta.env.VITE_ENGINE_MOCK === "1") {
    return { ok: true, data: mockPayload() };
  }
  const base = import.meta.env.VITE_ENGINE_API_URL;
  if (!base) return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  try {
    const response = await fetch(`${base}/v1/bots`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ bots }),
    });
    if (!response.ok) throw new Error("engine");
    const data = (await response.json()) as EnginePayload;
    return { ok: true, data };
  } catch {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
}

export async function enginePostMode(
  accessToken: string,
  mode: EngineMode,
): Promise<EngineResult> {
  if (import.meta.env.VITE_ENGINE_MOCK === "1") {
    return { ok: true, data: mockPayload() };
  }
  const base = import.meta.env.VITE_ENGINE_API_URL;
  if (!base) return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  try {
    const response = await fetch(`${base}/v1/mode`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (!response.ok) throw new Error("engine");
    const data = (await response.json()) as EnginePayload;
    return { ok: true, data };
  } catch {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
}

export async function enginePostRevoke(accessToken: string): Promise<EngineResult> {
  if (import.meta.env.VITE_ENGINE_MOCK === "1") {
    return { ok: true, data: mockPayload() };
  }
  const base = import.meta.env.VITE_ENGINE_API_URL;
  if (!base) return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  try {
    const response = await fetch(`${base}/v1/revoke`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error("engine");
    const data = (await response.json()) as EnginePayload;
    return { ok: true, data };
  } catch {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
}

export async function enginePostStop(accessToken: string): Promise<EngineResult> {
  if (import.meta.env.VITE_ENGINE_MOCK === "1") {
    return { ok: true, data: mockPayload() };
  }
  const base = import.meta.env.VITE_ENGINE_API_URL;
  if (!base) return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  try {
    const response = await fetch(`${base}/v1/stop`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    if (!response.ok) throw new Error("engine");
    const data = (await response.json()) as EnginePayload;
    return { ok: true, data };
  } catch {
    return { ok: false, disconnected: true, attemptedAt: new Date().toISOString() };
  }
}
