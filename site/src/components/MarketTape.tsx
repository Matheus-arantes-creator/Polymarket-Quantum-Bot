import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n";
import { loadTape, type TapeQuote } from "../markets";

function pct(value: number | null): string {
  if (value == null) return "-";
  return `${Math.round(value * 100)}%`;
}

export function MarketTape() {
  const { t } = useI18n();
  const [rows, setRows] = useState<TapeQuote[] | null>(null);
  const [flash, setFlash] = useState<Record<string, "up" | "down">>({});
  const prev = useRef<Record<string, number>>({});

  useEffect(() => {
    let stop = false;
    const run = () => {
      loadTape(fetch).then((next) => {
        if (stop) return;
        const marks: Record<string, "up" | "down"> = {};
        for (const row of next) {
          if (row.yes == null) continue;
          const before = prev.current[row.id];
          if (before != null && row.yes !== before) {
            marks[row.id] = row.yes > before ? "up" : "down";
          }
          prev.current[row.id] = row.yes;
        }
        setFlash(marks);
        setRows(next);
      });
    };
    run();
    const timer = window.setInterval(run, 20000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, []);

  return (
    <div className="tape" aria-label={t.markets.title}>
      <span className="paper-seal">{t.paperSeal}</span>
      {rows === null ? (
        <span className="skeleton tape-skel" />
      ) : rows.length === 0 ? (
        <span className="empty-note">{t.markets.empty}</span>
      ) : (
        rows.map((row) => (
          <a key={row.id} href={row.href} target="_blank" rel="noreferrer">
            <span>{row.question}</span>
            <strong className={flash[row.id] ? `flash-${flash[row.id]}` : ""}>
              {t.markets.yes} {pct(row.yes)}
            </strong>
          </a>
        ))
      )}
    </div>
  );
}
