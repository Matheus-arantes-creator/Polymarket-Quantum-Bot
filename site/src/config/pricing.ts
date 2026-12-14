export const RECEIVING_WALLET = "SUA_CARTEIRA";
export const FOUNDER_SLOTS_TOTAL = 20;
export const FOUNDER_SLOTS_LEFT = 20;
export const FOUNDER_ACTIVE = true;

export const PLANS = [
  { id: "1d", days: 1, full: 9.99, founder: null, badge: "promo", founderEligible: false },
  { id: "7d", days: 7, full: 39, founder: 19, badge: null, founderEligible: true },
  { id: "30d", days: 30, full: 97, founder: 49, badge: null, founderEligible: true },
  { id: "90d", days: 90, full: 149, founder: 99, badge: "bestValue", founderEligible: true },
] as const;

export type PlanId = (typeof PLANS)[number]["id"];
export type PlanBadge = "promo" | "bestValue" | null;

export interface PlanQuote {
  id: PlanId;
  days: number;
  full: number;
  founder: number | null;
  badge: PlanBadge;
  founderEligible: boolean;
}

export interface ShownPrice {
  amount: number;
  compareAt: number | null;
  founder: boolean;
}

export function priceFor(
  plan: PlanQuote,
  founderActive: boolean,
  slotsLeft: number,
): ShownPrice {
  const useFounder =
    founderActive &&
    slotsLeft > 0 &&
    plan.founderEligible &&
    plan.founder != null;
  if (useFounder) {
    return { amount: plan.founder as number, compareAt: plan.full, founder: true };
  }
  return { amount: plan.full, compareAt: null, founder: false };
}

export function staticQuotes(): PlanQuote[] {
  return PLANS.map((plan) => ({
    id: plan.id,
    days: plan.days,
    full: plan.full,
    founder: plan.founder,
    badge: plan.badge,
    founderEligible: plan.founderEligible,
  }));
}
