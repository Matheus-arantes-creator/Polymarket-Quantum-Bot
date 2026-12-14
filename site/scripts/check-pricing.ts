import assert from "node:assert/strict";
import { PLANS, priceFor, staticQuotes } from "../src/config/pricing.ts";

const ids = PLANS.map((plan) => plan.id);
assert.deepEqual([...ids], ["1d", "7d", "30d", "90d"]);
assert.equal(PLANS[0].badge, "promo");
assert.equal(PLANS[1].badge, null);
assert.equal(PLANS[2].badge, null);
assert.equal(PLANS[3].badge, "bestValue");

const byId = Object.fromEntries(staticQuotes().map((plan) => [plan.id, plan]));

const founderOn = priceFor(byId["7d"], true, 20);
assert.equal(founderOn.amount, 19);
assert.equal(founderOn.compareAt, 39);
assert.equal(founderOn.founder, true);

const founderOff = priceFor(byId["7d"], false, 20);
assert.equal(founderOff.amount, 39);
assert.equal(founderOff.compareAt, null);
assert.equal(founderOff.founder, false);

const slotsGone = priceFor(byId["90d"], true, 0);
assert.equal(slotsGone.amount, 149);
assert.equal(slotsGone.compareAt, null);
assert.equal(slotsGone.founder, false);

const day = priceFor(byId["1d"], true, 20);
assert.equal(day.amount, 9.99);
assert.equal(day.compareAt, null);
assert.equal(day.founder, false);

console.log("pricing ok");
