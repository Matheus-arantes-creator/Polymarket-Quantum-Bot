import { useMemo, useState } from "react";
import { MarketCard, PriceChart } from "../live/widgets";
import { cents, useLive, type CardMarket, type MarketGroup } from "../live/feed";
import { navigate } from "../router";
import { usePath } from "../router";
import { useHomeLang } from "../vitrine/lang";
import { displayTitle, formatEnds, formatPct, formatVolume } from "../vitrine/title";

const FILTERS: { id: "todos" | MarketGroup; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "cripto", label: "Cripto" },
  { id: "politica", label: "Política" },
  { id: "esportes", label: "Esportes" },
  { id: "clima", label: "Clima" },
];

export function MarketsRoute() {
  const path = usePath();
  if (path.startsWith("/mercado/")) {
    const slug = decodeURIComponent(path.slice("/mercado/".length));
    return <MarketDetail slug={slug} />;
  }
  return <MarketsPage />;
}

function MarketsPage() {
  const { cards, at } = useLive();
  const { lang, c } = useHomeLang();
  const filters = [
    { id: "todos" as const, label: lang === "en" ? "All" : "Todos" },
    { id: "cripto" as const, label: lang === "en" ? "Crypto" : "Cripto" },
    { id: "politica" as const, label: lang === "en" ? "Politics" : "Política" },
    { id: "esportes" as const, label: lang === "en" ? "Sports" : "Esportes" },
    { id: "clima" as const, label: lang === "en" ? "Weather" : "Clima" },
  ];
  const [group, setGroup] = useState<(typeof FILTERS)[number]["id"]>("todos");
  const [query, setQuery] = useState("");
  const shown = cards.filter((card) => {
    if (group !== "todos" && card.category !== group) return false;
    if (query && !`${card.source} ${card.title}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });
  const featured = shown[0];
  return (
    <section className="wrap section">
      <h1>{lang === "en" ? "Live markets" : "Mercados ao vivo"}</h1>
      <p className="lead">{lang === "en" ? "Prices from Polymarket, updated here." : "Preços da Polymarket, atualizados aqui."}</p>
      <div className="filters">
        {filters.map((item) => (
          <button key={item.id} className={group === item.id ? "ghost on" : "ghost"} type="button" onClick={() => setGroup(item.id)}>
            {item.label}
          </button>
        ))}
        <input className="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={lang === "en" ? "Search markets" : "Buscar mercado"} aria-label={lang === "en" ? "Search markets" : "Buscar mercado"} />
      </div>
      {featured ? (
        <PriceChart
          market={featured}
          yesLabel={c.grok.yes}
          noLabel={c.grok.no}
          locale={lang === "pt" ? "pt-BR" : "en-US"}
          weekLabel={c.grok.week}
          maxLabel={c.grok.all}
        />
      ) : <p className="empty">{lang === "en" ? "No market with volume in this filter." : "Nenhum mercado com volume neste filtro."}</p>}
      <div className="grid-3" style={{ marginTop: 16 }}>
        {shown.map((market) => <MarketCard key={market.slug} market={market} />)}
      </div>
      <p className="muted">{lang === "en" ? "Updated" : "Atualizado"} {at ? new Date(at).toLocaleTimeString(lang === "pt" ? "pt-BR" : "en-US") : ""}</p>
    </section>
  );
}

export function marketWatchers(card: CardMarket): string[] {
  const names = ["Dutch Book"];
  const blob = card.title.toLowerCase();
  if (card.category === "cripto") {
    names.push("Caça-Queda", "Cripto Curto");
    if (/15/.test(blob)) names.push("Oscilação", "Consenso de Carteiras");
  }
  if (card.category === "clima") names.push("Clima por Cidade");
  const ms = new Date(card.end).getTime() - Date.now();
  if (ms > 0 && ms < 72 * 3600 * 1000) names.push("Reta Final");
  if (card.volume > 1000) names.push("Maker Spread");
  names.push("Copy Baleia, se você indicar uma carteira");
  return names;
}

function MarketDetail({ slug }: { slug: string }) {
  const { cards, at } = useLive();
  const { lang, c } = useHomeLang();
  const market = useMemo(() => cards.find((card) => card.slug === slug) ?? null, [cards, slug]);
  const watchers = market
    ? marketWatchers(market).map((name) => (lang === "en" && name.startsWith("Copy Baleia, se") ? "Copy Baleia, if you name a wallet" : name))
    : [];
  if (!market) {
    return (
      <section className="wrap section">
        <h1>{lang === "en" ? "Market" : "Mercado"}</h1>
        <p>{lang === "en" ? "This market is not in the current read." : "Este mercado não está na leitura atual."}</p>
        <button className="ghost" type="button" onClick={() => navigate("/mercados")}>{lang === "en" ? "Back to markets" : "Voltar aos mercados"}</button>
      </section>
    );
  }
  return (
    <section className="wrap section">
      <p><button className="ghost" type="button" onClick={() => navigate("/mercados")}>{c.nav.markets}</button></p>
      <h1>{displayTitle(market, lang)}</h1>
      <p className="chart-now v-mono">{c.grok.yes} {formatPct(market.yes, lang)} · {c.grok.no} {formatPct(market.no, lang)}</p>
      <PriceChart
        market={market}
        yesLabel={c.grok.yes}
        noLabel={c.grok.no}
        locale={lang === "pt" ? "pt-BR" : "en-US"}
        weekLabel={c.grok.week}
        maxLabel={c.grok.all}
      />
      <div className="grid-3" style={{ marginTop: 16 }}>
        <article className="stat"><span className="muted">{c.volume}</span><strong>{formatVolume(market.volume, lang)}</strong></article>
        <article className="stat"><span className="muted">{lang === "en" ? "Ends" : "Encerra"}</span><strong>{formatEnds(market.end, at || Date.now(), lang)}</strong></article>
        <article className="stat">
          <span className="muted">{lang === "en" ? "Book" : "Livro"}</span>
          <strong>
            {market.bid != null && market.ask != null
              ? `${lang === "en" ? "bid" : "compra"} ${cents(market.bid)} · ${lang === "en" ? "ask" : "venda"} ${cents(market.ask)}`
              : (lang === "en" ? "No public quote right now" : "sem oferta pública agora")}
          </strong>
        </article>
      </div>
      <h2>{lang === "en" ? "Robots that read this market" : "Quem olharia este mercado"}</h2>
      <ul>{watchers.map((name) => <li key={name}>{name}</li>)}</ul>
      <p><a href={`https://polymarket.com/event/${market.slug}`} target="_blank" rel="noreferrer">{lang === "en" ? "Open on Polymarket" : "Ver na Polymarket"}</a></p>
    </section>
  );
}
