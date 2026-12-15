import { portuguese, type CardMarket } from "../live/feed";
import type { HomeLang } from "./copy";

export function displayTitle(market: CardMarket, lang: HomeLang): string {
  const original = (market.source || market.title).replace(/\s+/g, " ").trim();
  if (lang === "en") return original;
  return portuguese(original).replace(/\b(\d{1,3}(?:,\d{3})+(?:\.\d+)?)\b/g, (group) =>
    new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 20 }).format(Number(group.replace(/,/g, ""))),
  );
}

export function formatPct(value: number, lang: HomeLang): string {
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value * 100)}%`;
}

export function formatVolume(value: number, lang: HomeLang): string {
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  return `${new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(value)} USDC`;
}

export function formatEnds(iso: string, now: number, lang: HomeLang): string {
  const ms = new Date(iso).getTime() - now;
  if (!iso || !Number.isFinite(ms) || ms <= 0) return lang === "pt" ? "encerrando" : "closing";
  const minutes = Math.floor(ms / 60000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return lang === "pt" ? `${days} dias` : `${days} d`;
}

export function formatUsd(amount: number, lang: HomeLang): string {
  const locale = lang === "pt" ? "pt-BR" : "en-US";
  return `US$ ${new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}
