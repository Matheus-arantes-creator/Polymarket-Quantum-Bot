export function usdcUnits(price: string): bigint {
  const [whole, frac = ""] = price.split(".");
  const cents = BigInt(whole || "0") * 100n + BigInt((frac + "00").slice(0, 2));
  return cents * 10_000n;
}

export function encodeTransfer(to: string, units: bigint): `0x${string}` {
  const addr = to.slice(2).toLowerCase().padStart(64, "0");
  const amt = units.toString(16).padStart(64, "0");
  return `0xa9059cbb${addr}${amt}`;
}

export const POLYGON_CHAIN = "0x89";
