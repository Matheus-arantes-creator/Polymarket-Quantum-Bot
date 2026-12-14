export type BotMinPlan = "1d" | "full";
export type BotIcon =
  | "scales"
  | "drop"
  | "spread"
  | "flag"
  | "whale"
  | "shield"
  | "spark"
  | "wave"
  | "cloud"
  | "nodes";

export interface Localized {
  pt: string;
  es: string;
  en: string;
}

export interface BotCard {
  id: string;
  minPlan: BotMinPlan;
  icon: BotIcon;
  name: Localized;
  market: Localized;
  oneLiner: Localized;
}

export const BOTS: readonly BotCard[] = [
  {
    id: "arbitrage",
    minPlan: "1d",
    icon: "scales",
    name: { pt: "Dutch Book", es: "Dutch Book", en: "Dutch Book" },
    market: {
      pt: "Qualquer mercado binário líquido",
      es: "Cualquier mercado binario líquido",
      en: "Any liquid binary market",
    },
    oneLiner: {
      pt: "Compra SIM e NÃO quando a soma dos dois fica abaixo de 1 depois da taxa",
      es: "Compra SÍ y NO cuando la suma de los dos queda por debajo de 1 después de la tasa",
      en: "Buys YES and NO when the two prices sum to less than 1 after the fee",
    },
  },
  {
    id: "dump_hedge",
    minPlan: "1d",
    icon: "drop",
    name: { pt: "Caça-Queda", es: "Caza-Caída", en: "Dump Hunt" },
    market: {
      pt: "Cripto Up/Down 5, 15 e 60 min",
      es: "Cripto Up/Down 5, 15 y 60 min",
      en: "Crypto Up/Down 5, 15 and 60 min",
    },
    oneLiner: {
      pt: "Entra na perna que despencou rápido e protege com a outra se a soma couber",
      es: "Entra en la pata que cayó rápido y cubre con la otra si la suma cabe",
      en: "Enters the leg that dropped fast and hedges with the other if the sum fits",
    },
  },
  {
    id: "market_making",
    minPlan: "1d",
    icon: "spread",
    name: { pt: "Maker Spread", es: "Maker Spread", en: "Maker Spread" },
    market: {
      pt: "Top mercados por volume",
      es: "Principales mercados por volumen",
      en: "Top markets by volume",
    },
    oneLiner: {
      pt: "Cota compra e venda em volta do meio com cancelamento e recotação",
      es: "Cotiza compra y venta alrededor del medio, con cancelación y nueva cotización",
      en: "Quotes bid and ask around the mid, with cancel and requote",
    },
  },
  {
    id: "convergence",
    minPlan: "1d",
    icon: "flag",
    name: { pt: "Reta Final", es: "Recta Final", en: "Final Stretch" },
    market: {
      pt: "Mercados que resolvem em até 72 h",
      es: "Mercados que resuelven en hasta 72 h",
      en: "Markets that resolve within 72 h",
    },
    oneLiner: {
      pt: "Compra o favorito perto da resolução quando o preço ainda deixa margem depois da taxa",
      es: "Compra el favorito cerca de la resolución cuando el precio aún deja margen después de la tasa",
      en: "Buys the favorite near resolution when the price still leaves room after the fee",
    },
  },
  {
    id: "whale_copy",
    minPlan: "1d",
    icon: "whale",
    name: { pt: "Copy Baleia", es: "Copy Ballena", en: "Whale Copy" },
    market: {
      pt: "Mercados onde a carteira opera",
      es: "Mercados donde opera la cartera",
      en: "Markets where that wallet trades",
    },
    oneLiner: {
      pt: "Segue carteiras que você escolhe, com teto de valor e filtro de preço",
      es: "Sigue carteras que tú eliges, con techo de valor y filtro de precio",
      en: "Follows wallets you choose, with a size cap and a price filter",
    },
  },
  {
    id: "risk_exit",
    minPlan: "full",
    icon: "shield",
    name: { pt: "Escudo", es: "Escudo", en: "Shield" },
    market: {
      pt: "Todas as posições",
      es: "Todas las posiciones",
      en: "All positions",
    },
    oneLiner: {
      pt: "Gerenciador de saída e risco: stop win, stop loss, tese invalidada, fim de janela, kill switch",
      es: "Gestor de salida y riesgo: stop win, stop loss, tesis invalidada, fin de ventana, kill switch",
      en: "Exit and risk manager: stop win, stop loss, thesis broken, window end, kill switch",
    },
  },
  {
    id: "crypto_short",
    minPlan: "full",
    icon: "spark",
    name: { pt: "Cripto Curto", es: "Cripto Corto", en: "Short Crypto" },
    market: {
      pt: "BTC, ETH, SOL Up/Down 5, 15 e 60 min",
      es: "BTC, ETH, SOL Up/Down 5, 15 y 60 min",
      en: "BTC, ETH, SOL Up/Down 5, 15 and 60 min",
    },
    oneLiner: {
      pt: "Probabilidade justa por modelo (Φ(d2) com preço spot) contra o preço do mercado, com filtro de sessão",
      es: "Probabilidad justa por modelo (Φ(d2) con precio spot) contra el precio del mercado, con filtro de sesión",
      en: "Model fair probability (Φ(d2) with the spot price) against the market price, with a session filter",
    },
  },
  {
    id: "oscillation",
    minPlan: "full",
    icon: "wave",
    name: { pt: "Oscilação", es: "Oscilación", en: "Oscillation" },
    market: {
      pt: "BTC, ETH e SOL Up/Down 15 min",
      es: "BTC, ETH y SOL Up/Down 15 min",
      en: "BTC, ETH and SOL Up/Down 15 min",
    },
    oneLiner: {
      pt: "Detecta vai e vem dentro da janela e entra contra o último movimento, só maker",
      es: "Detecta el vaivén dentro de la ventana y entra contra el último movimiento, solo maker",
      en: "Spots back-and-forth inside the window and fades the last move, maker only",
    },
  },
  {
    id: "weather_city",
    minPlan: "full",
    icon: "cloud",
    name: { pt: "Clima por Cidade", es: "Clima por Ciudad", en: "City Weather" },
    market: {
      pt: "Mercados de temperatura de 16 cidades",
      es: "Mercados de temperatura de 16 ciudades",
      en: "Temperature markets for 16 cities",
    },
    oneLiner: {
      pt: "Probabilidade pela contagem de membros do ensemble Open-Meteo contra o preço da faixa de temperatura",
      es: "Probabilidad por el conteo de miembros del ensemble Open-Meteo contra el precio del rango de temperatura",
      en: "Probability from the Open-Meteo ensemble member count against the temperature-band price",
    },
  },
  {
    id: "wallet_consensus",
    minPlan: "full",
    icon: "nodes",
    name: { pt: "Consenso de Carteiras", es: "Consenso de Carteras", en: "Wallet Consensus" },
    market: {
      pt: "BTC Up/Down 15 min",
      es: "BTC Up/Down 15 min",
      en: "BTC Up/Down 15 min",
    },
    oneLiner: {
      pt: "Entra quando 2 ou mais carteiras pontuadas convergem no mesmo lado da janela",
      es: "Entra cuando 2 o más carteras puntuadas convergen en el mismo lado de la ventana",
      en: "Enters when 2 or more scored wallets converge on the same side of the window",
    },
  },
];
