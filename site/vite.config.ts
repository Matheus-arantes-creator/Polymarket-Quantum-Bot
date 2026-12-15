import { request as httpsRequest } from "node:https";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

const HISTORY_INTERVALS = new Set(["1h", "6h", "1d", "1w", "1m", "max"]);
const ELON_SLUG = "elon-musk-of-tweets-december-8-december-15-2026";

let elonCache: { at: number; event: Record<string, unknown> | null } | null = null;

function gammaGet(ip: string, path: string): Promise<string> {
  return new Promise((resolvePromise, reject) => {
    const req = httpsRequest({
      host: ip,
      servername: "gamma-api.polymarket.com",
      path,
      method: "GET",
      timeout: 12000,
      headers: {
        host: "gamma-api.polymarket.com",
        accept: "application/json",
        "user-agent": "TradynLeitura/1.0",
      },
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
    req.end();
  });
}

async function elonTweetEvent(): Promise<Record<string, unknown> | null> {
  const freshFor = elonCache?.event ? 60_000 : 15_000;
  if (elonCache && Date.now() - elonCache.at < freshFor) return elonCache.event;
  try {
    const dnsRes = await fetch("https://cloudflare-dns.com/dns-query?name=gamma-api.polymarket.com&type=A", {
      headers: { accept: "application/dns-json" },
    });
    const dns = await dnsRes.json() as { Answer?: { type: number; data: string }[] };
    const ip = dns.Answer?.find((row) => row.type === 1 && /^\d+\.\d+\.\d+\.\d+$/.test(row.data))?.data;
    if (!ip) throw new Error("sem ip");
    const body = await gammaGet(ip, `/events?slug=${ELON_SLUG}`);
    const parsed = JSON.parse(body) as unknown;
    const event = Array.isArray(parsed) ? parsed[0] : parsed;
    const row = event && typeof event === "object" ? event as Record<string, unknown> : null;
    elonCache = { at: Date.now(), event: row && row.slug === ELON_SLUG ? row : null };
  } catch {
    elonCache = { at: Date.now(), event: elonCache?.event ?? null };
  }
  return elonCache.event;
}

function withElon(text: string, event: Record<string, unknown> | null): string {
  if (!event) return text;
  try {
    const payload = JSON.parse(text) as { events?: unknown };
    const events = Array.isArray(payload.events) ? payload.events : [];
    const has = events.some((item) => item && typeof item === "object" && (item as { slug?: string }).slug === ELON_SLUG);
    if (!has) events.push(event);
    return JSON.stringify({ ...payload, events });
  } catch {
    return text;
  }
}

function historicoDev(): Plugin {
  return {
    name: "historico-dev",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const raw = req.url ?? "";
        const board = raw.startsWith("/api/leitura.php");
        const history = raw.startsWith("/api/historico.php");
        const wallet = raw.startsWith("/api/carteira.php");
        if (!board && !history && !wallet) {
          next();
          return;
        }
        try {
          if (wallet) {
            const carteira = new URL(raw, "http://127.0.0.1").searchParams.get("carteira") ?? "";
            if (!/^0x[a-fA-F0-9]{40}$/.test(carteira)) {
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end('{"ok":false}');
              return;
            }
          }
          if (history) {
            const query = new URL(raw, "http://127.0.0.1").searchParams;
            const token = query.get("token") ?? "";
            const interval = query.get("intervalo") ?? "1d";
            if (!/^\d{8,120}$/.test(token) || !HISTORY_INTERVALS.has(interval)) {
              res.statusCode = 200;
              res.setHeader("Content-Type", "application/json");
              res.end('{"history":[]}');
              return;
            }
          }
          const upstream = await fetch(`https://tradyn.odysseusia.com${raw.split("?")[0]}?${new URL(raw, "http://127.0.0.1").searchParams.toString()}`);
          const fallback = history ? '{"history":[]}' : wallet ? '{"ok":false}' : '{"events":[]}';
          const upstreamText = upstream.ok ? await upstream.text() : fallback;
          const text = board ? withElon(upstreamText, await elonTweetEvent()) : upstreamText;
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(text);
        } catch {
          res.statusCode = 200;
          res.setHeader("Content-Type", "application/json");
          res.end(history ? '{"history":[]}' : wallet ? '{"ok":false}' : '{"events":[]}');
        }
      });
    },
  };
}

function dropLegacyHero(): Plugin {
  return {
    name: "drop-legacy-hero",
    closeBundle() {
      rmSync("dist/hero", { recursive: true, force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  const admin = mode === "admin";
  return {
    plugins: [historicoDev(), react(), ...(admin ? [] : [dropLegacyHero()])],
    base: "/",
    build: {
      outDir: admin ? "dist-admin" : "dist",
      assetsDir: "assets",
      rollupOptions: {
        input: resolve(admin ? "admin.html" : "index.html"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8088",
          changeOrigin: true,
        },
      },
    },
  };
});
