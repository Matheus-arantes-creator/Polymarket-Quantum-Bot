import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  FOUNDER_ACTIVE,
  FOUNDER_SLOTS_LEFT,
  FOUNDER_SLOTS_TOTAL,
  RECEIVING_WALLET,
  priceFor,
  staticQuotes,
  type PlanId,
  type PlanQuote,
  type ShownPrice,
} from "./config/pricing";

const ORDER: PlanId[] = ["1d", "7d", "30d", "90d"];

export interface Catalog {
  plans: PlanQuote[];
  founderActive: boolean;
  slotsLeft: number;
  slotsTotal: number;
  wallet: string;
  fromApi: boolean;
}

const fallback = (): Catalog => ({
  plans: staticQuotes(),
  founderActive: FOUNDER_ACTIVE,
  slotsLeft: FOUNDER_SLOTS_LEFT,
  slotsTotal: FOUNDER_SLOTS_TOTAL,
  wallet: RECEIVING_WALLET,
  fromApi: false,
});

const CatalogContext = createContext<Catalog>(fallback());

function asBadge(value: unknown): PlanQuote["badge"] {
  if (value === "promo" || value === "bestValue") return value;
  return null;
}

function readPlans(raw: unknown): PlanQuote[] | null {
  if (!Array.isArray(raw)) return null;
  const mapped: PlanQuote[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    const id = row.id;
    if (id !== "1d" && id !== "7d" && id !== "30d" && id !== "90d") continue;
    const full = Number(row.full);
    const founder = row.founder == null ? null : Number(row.founder);
    if (!Number.isFinite(full)) return null;
    mapped.push({
      id,
      days: Number(row.days),
      full,
      founder: founder != null && Number.isFinite(founder) ? founder : null,
      badge: asBadge(row.badge),
      founderEligible: Boolean(row.founder_eligible),
    });
  }
  if (!ORDER.every((id) => mapped.some((plan) => plan.id === id))) return null;
  return ORDER.map((id) => mapped.find((plan) => plan.id === id) as PlanQuote);
}

export function CatalogProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog>(fallback);
  useEffect(() => {
    let cancel = false;
    fetch("/api/pricing.php")
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("pricing"))))
      .then((data: unknown) => {
        if (cancel || !data || typeof data !== "object") return;
        const bag = data as Record<string, unknown>;
        const plans = readPlans(bag.plans);
        if (!plans) return;
        const wallet = typeof bag.receiving_wallet === "string" && bag.receiving_wallet !== ""
          ? bag.receiving_wallet
          : RECEIVING_WALLET;
        setCatalog({
          plans,
          founderActive: Boolean(bag.founder_active),
          slotsLeft: Number(bag.founder_slots_left),
          slotsTotal: Number(bag.founder_slots_total),
          wallet,
          fromApi: true,
        });
      })
      .catch(() => {
        /* reserva estática */
      });
    return () => {
      cancel = true;
    };
  }, []);
  return <CatalogContext.Provider value={catalog}>{children}</CatalogContext.Provider>;
}

export function useCatalog(): Catalog {
  return useContext(CatalogContext);
}

export function shown(plan: PlanQuote, catalog: Catalog): ShownPrice {
  return priceFor(plan, catalog.founderActive, catalog.slotsLeft);
}
