import assert from "node:assert/strict";
import { loadMarkets, parseEvents } from "../src/markets.ts";

const fixture = [
  {
    slug: "btc-updown-5m-1797338700",
    endDate: "2026-12-14T12:05:00Z",
    markets: [{ outcomes: '["Up","Down"]', outcomePrices: '["0.62","0.38"]' }],
  },
  {
    slug: "eth-updown-15m-1797338700",
    endDate: "2026-12-14T12:15:00Z",
    markets: [{ outcomes: ["Up", "Down"], outcomePrices: [0.55, 0.45] }],
  },
  {
    slug: "sol-updown-1h-1797336000",
    endDate: "2026-12-14T13:00:00Z",
    markets: [{ outcomes: '["Up","Down"]', outcomePrices: '["0.41","0.59"]' }],
  },
  {
    slug: "hype-updown-15m-1797338700",
    endDate: "2026-12-14T12:15:00Z",
    markets: [],
  },
  {
    slug: "bitcoin-up-or-down-december-15-7am-et",
    endDate: "2025-12-15T12:00:00Z",
    markets: [],
  },
];

const kept = parseEvents(fixture).map((market) => market.slug);
assert.deepEqual(kept, [
  "btc-updown-5m-1797338700",
  "eth-updown-15m-1797338700",
  "sol-updown-1h-1797336000",
]);

const failFetch: typeof fetch = async () => {
  throw new Error("sem rede");
};
const fallback = await loadMarkets(failFetch, Date.parse("2026-12-14T12:00:00Z"));
assert.equal(fallback.source, "illustrative");
assert.equal(fallback.markets.length, 3);
assert.ok(fallback.markets.every((market) => market.href === "" && market.slug.startsWith("ilustrativo-")));

const live = await loadMarkets(fetch);
const sample = live.markets.slice(0, 4).map((market) => market.slug).join(", ");
console.log(`markets ok; live source=${live.source} count=${live.markets.length} sample=${sample}`);
