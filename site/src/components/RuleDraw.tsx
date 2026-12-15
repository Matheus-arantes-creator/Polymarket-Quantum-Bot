const FALLBACK: Record<string, { a?: string; b?: string; c?: string; d?: string }> = {
  arbitrage: { a: "SIM", b: "NÃO", c: "+", d: "soma abaixo de 1" },
  dump_hedge: { d: "queda com proteção" },
  market_making: { a: "venda", b: "compra" },
  convergence: { d: "perto do fim" },
  whale_copy: { d: "o mesmo lado" },
  risk_exit: { d: "sai pela regra" },
  crypto_short: { d: "modelo e preço" },
  oscillation: { d: "contra o último movimento" },
  weather_city: { d: "faixa e previsão" },
  wallet_consensus: { d: "duas ou mais" },
};

export function RuleDraw({ id, labels }: { id: string; labels?: { a?: string; b?: string; c?: string; d?: string } }) {
  const text = (key: "a" | "b" | "c" | "d") => labels?.[key] ?? FALLBACK[id]?.[key] ?? "";
  if (id === "arbitrage") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <rect x="8" y="8" width="78" height="36" rx="8" />
        <rect x="112" y="8" width="78" height="36" rx="8" />
        <text x="47" y="31">{text("a")}</text>
        <text x="151" y="31">{text("b")}</text>
        <text x="98" y="30">{text("c")}</text>
        <text x="8" y="66">{text("d")}</text>
      </svg>
    );
  }
  if (id === "dump_hedge") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <path d="M12 16 L70 58 L108 34" />
        <path className="soft" d="M108 34 L180 22" />
        <text x="12" y="72">{text("d")}</text>
      </svg>
    );
  }
  if (id === "market_making") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <path d="M16 18 H150" />
        <path className="gold" d="M16 38 H190" />
        <path d="M16 58 H130" />
        <text x="156" y="22">{text("a")}</text>
        <text x="156" y="62">{text("b")}</text>
      </svg>
    );
  }
  if (id === "convergence") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <path d="M12 62 C70 60 120 48 196 14" />
        <path className="gold" d="M188 8 V28 H168" />
        <text x="12" y="74">{text("d")}</text>
      </svg>
    );
  }
  if (id === "whale_copy") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <circle cx="46" cy="28" r="16" />
        <circle cx="150" cy="28" r="16" />
        <path d="M70 28 H126" />
        <path d="M116 20 L128 28 L116 36" />
        <text x="70" y="66">{text("d")}</text>
      </svg>
    );
  }
  if (id === "risk_exit") {
    return (
      <svg viewBox="0 0 220 104" aria-hidden="true">
        <path d="M110 4 l30 12 v14 c0 16-14 24-30 28-16-4-30-12-30-28 V16 z" />
        <text x="8" y="96">{text("d")}</text>
      </svg>
    );
  }
  if (id === "crypto_short") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <path d="M12 50 H190" />
        <path className="gold" d="M12 24 H190" />
        <text x="12" y="72">{text("d")}</text>
      </svg>
    );
  }
  if (id === "oscillation") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <path d="M8 40 C28 12 48 68 68 40 S108 12 128 40 S168 68 208 40" />
        <text x="12" y="72">{text("d")}</text>
      </svg>
    );
  }
  if (id === "weather_city") {
    return (
      <svg viewBox="0 0 220 78" aria-hidden="true">
        <rect x="24" y="12" width="22" height="48" rx="11" />
        <path d="M70 18 H190 M70 38 H160 M70 58 H130" />
        <text x="70" y="74">{text("d")}</text>
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 220 78" aria-hidden="true">
      <circle cx="58" cy="30" r="10" />
      <circle className="gold" cx="104" cy="30" r="10" />
      <circle className="gold" cx="150" cy="30" r="10" />
      <text x="48" y="66">{text("d")}</text>
    </svg>
  );
}
