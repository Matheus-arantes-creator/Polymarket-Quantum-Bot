export type Lang = "en" | "pt";
export type Tone = "yes" | "no" | "neutral";

export interface Strategy {
  name: string;
  body: string;
}

export interface LedgerItem {
  index: string;
  title: string;
  body: string;
}

export interface Plan {
  name: string;
  price: string;
  period: string;
  status: string;
  points: string[];
  cta: "github" | "waitlist" | "soon";
  ctaLabel: string;
}

export interface Copy {
  title: string;
  langLabel: string;
  opensNewTab: string;
  skip: string;
  menu: string;
  close: string;
  nav: {
    problem: string;
    how: string;
    difference: string;
    plans: string;
    roadmap: string;
    waitlist: string;
  };
  tickerLabel: string;
  ticker: { text: string; tone: Tone }[];
  hero: {
    mark: string;
    titleLead: string;
    titleEm: string;
    sub: string;
    github: string;
    waitlist: string;
    x: string;
  };
  panel: {
    desk: string;
    badge: string;
    market: string;
    question: string;
    price: string;
    yes: string;
    no: string;
    yesPrice: string;
    noPrice: string;
    sample: string;
    ruleLabel: string;
    rule: string;
    sourceLabel: string;
    source: string;
    orderLabel: string;
    order: string;
  };
  problem: {
    index: string;
    kicker: string;
    title: string;
    items: LedgerItem[];
  };
  how: {
    index: string;
    kicker: string;
    title: string;
    lead: string;
    strategyLabel: string;
    strategies: Strategy[];
    facts: { label: string; body: string }[];
  };
  difference: {
    index: string;
    kicker: string;
    title: string;
    items: LedgerItem[];
  };
  plans: {
    index: string;
    kicker: string;
    title: string;
    lead: string;
    items: Plan[];
    feeLabel: string;
    feeValue: string;
    fee: string;
  };
  roadmap: {
    index: string;
    kicker: string;
    title: string;
    lead: string;
    planned: string;
    items: { name: string; body: string }[];
  };
  waitlist: {
    index: string;
    kicker: string;
    title: string;
    body: string;
    cta: string;
  };
  footer: {
    advice: string;
    profit: string;
    geo: string;
    by: string;
    brand: string;
  };
}

export const copy: Record<Lang, Copy> = {
  en: {
    title: "Tradyn · Polymarket, with the rules in plain sight.",
    langLabel: "Language",
    opensNewTab: "opens in a new tab",
    skip: "Skip to content",
    menu: "Menu",
    close: "Close menu",
    nav: {
      problem: "Problem",
      how: "How it works",
      difference: "Difference",
      plans: "Plans",
      roadmap: "Roadmap",
      waitlist: "Waitlist",
    },
    tickerLabel: "Illustrative tape. These figures are samples, not live quotes.",
    ticker: [
      { text: "ILLUSTRATIVE", tone: "neutral" },
      { text: "EXAMPLE YES 0.64", tone: "yes" },
      { text: "EXAMPLE NO 0.36", tone: "no" },
      { text: "RULE BESIDE PRICE", tone: "neutral" },
      { text: "PAPER ONLY", tone: "neutral" },
      { text: "NOT A LIVE QUOTE", tone: "neutral" },
      { text: "SAMPLE SOURCE", tone: "neutral" },
      { text: "NO LIVE ORDER", tone: "neutral" },
    ],
    hero: {
      mark: "Tradyn",
      titleLead: "Polymarket, with the rules",
      titleEm: "in plain sight.",
      sub: "Open-source rules engine, near-zero cost, every market with its resolution rule beside the price.",
      github: "GitHub",
      waitlist: "Waitlist",
      x: "X @matheus_no_x",
    },
    panel: {
      desk: "Tradyn desk",
      badge: "Illustrative",
      market: "Example market",
      question: "Will the sample event resolve Yes?",
      price: "Price",
      yes: "YES",
      no: "NO",
      yesPrice: "0.64",
      noPrice: "0.36",
      sample: "Sample figures. Not a quote.",
      ruleLabel: "Resolution rule",
      rule: "Example only. This market resolves Yes if the example official source reports the sample event as Yes at the example deadline. Any other report resolves No.",
      sourceLabel: "Official source",
      source: "Example official source",
      orderLabel: "Order",
      order: "Sample, on paper. Strategy: convergence. Price: 0.64. The note would say the rule above is what allowed the order. This is not a live order.",
    },
    problem: {
      index: "01",
      kicker: "Problem",
      title: "Thousands of markets. The rule is the part that is easy to miss.",
      items: [
        {
          index: "01",
          title: "A crowded book",
          body: "Thousands of markets sit on one screen.",
        },
        {
          index: "02",
          title: "Hidden rules",
          body: "The resolution rule stays behind extra clicks.",
        },
        {
          index: "03",
          title: "70%",
          body: "of wallets lose on short crypto markets.",
        },
      ],
    },
    how: {
      index: "02",
      kicker: "How it works",
      title: "Five rule strategies. Paper first. Every order explained.",
      lead: "The loop reads the book, checks the rule, and writes the reason next to the price. Live orders stay off until you arm them.",
      strategyLabel: "Rule strategies",
      strategies: [
        {
          name: "Arbitrage",
          body: "Buy YES and NO when the two asks, plus fees, sum to less than the target.",
        },
        {
          name: "Sharp drop",
          body: "Buy a sharp drop and hedge the other side.",
        },
        {
          name: "Market making",
          body: "Quote both sides, maker first.",
        },
        {
          name: "Convergence",
          body: "Trade the high-probability band only when an edge filter passes.",
        },
        {
          name: "Copy whale",
          body: "Copy listed addresses through a filter. Off unless you turn it on.",
        },
      ],
      facts: [
        {
          label: "Paper trading",
          body: "Paper is the default. A real order waits until you arm it.",
        },
        {
          label: "Every order explained",
          body: "Strategy, price, and the rule that allowed the order sit with the fill.",
        },
        {
          label: "Geoblock check",
          body: "No new order if the region is blocked, or if the check fails.",
        },
        {
          label: "Grok, optional",
          body: "The module stays off until you enable it. It does not open an order by itself.",
        },
      ],
    },
    difference: {
      index: "03",
      kicker: "Why it is different",
      title: "The code is open, the path is checkable, and the wallet stays yours.",
      items: [
        {
          index: "01",
          title: "Open source",
          body: "The largest builders keep their code closed. This one is in the repository.",
        },
        {
          index: "02",
          title: "Auditable",
          body: "You can read the rule, the size, and the gate before an order exists.",
        },
        {
          index: "03",
          title: "Non-custodial",
          body: "The wallet always belongs to the user.",
        },
        {
          index: "04",
          title: "Grok Build",
          body: "Made with Grok Build.",
        },
      ],
    },
    plans: {
      index: "04",
      kicker: "Plans",
      title: "Self-host for nothing. The desk is a choice.",
      lead: "Open source is the product. The hosted desk adds the rule next to the price. Pro is not on sale yet.",
      items: [
        {
          name: "Open source",
          price: "US$ 0",
          period: "self-host",
          status: "Available",
          points: ["The repository", "You run it", "Paper by default"],
          cta: "github",
          ctaLabel: "GitHub",
        },
        {
          name: "Tradyn Free",
          price: "US$ 0",
          period: "the desk",
          status: "Waitlist",
          points: ["Resolution rules beside the market", "Market analysis"],
          cta: "waitlist",
          ctaLabel: "Waitlist",
        },
        {
          name: "Tradyn Pro",
          price: "US$ 19",
          period: "/ month",
          status: "Coming soon",
          points: ["Alerts", "Tuned strategies", "Scoreboard"],
          cta: "soon",
          ctaLabel: "Coming soon",
        },
      ],
      feeLabel: "Builder fee",
      feeValue: "0.5%",
      fee: "Transparent, up to 0.5% on an order placed through the site. The rate is shown before the order.",
    },
    roadmap: {
      index: "05",
      kicker: "Roadmap",
      title: "The public desk, then the alerts.",
      lead: "None of this is shipped as a hosted product yet. The order below is the sequence.",
      planned: "Planned",
      items: [
        {
          name: "Public scoreboard",
          body: "A board anyone can read.",
        },
        {
          name: "Resolution rules for every market",
          body: "The rule beside the price, across the book.",
        },
        {
          name: "Alerts",
          body: "A note when a rule you follow changes state.",
        },
        {
          name: "Tradyn Pro",
          body: "Alerts, tuned strategies, and the scoreboard. US$ 19 a month, when it opens.",
        },
      ],
    },
    waitlist: {
      index: "06",
      kicker: "Waitlist",
      title: "Get on the list.",
      body: "The button opens a GitHub issue titled Waitlist. Write your name and a contact. That is the whole form.",
      cta: "Waitlist",
    },
    footer: {
      advice: "Not financial advice.",
      profit: "No promise of profit.",
      geo: "Respect the Polymarket geoblock.",
      by: "by",
      brand: "Odysseus IA",
    },
  },
  pt: {
    title: "Tradyn · Polymarket, com as regras à vista.",
    langLabel: "Idioma",
    opensNewTab: "abre em nova aba",
    skip: "Pular para o conteúdo",
    menu: "Menu",
    close: "Fechar menu",
    nav: {
      problem: "Problema",
      how: "Como funciona",
      difference: "Diferença",
      plans: "Planos",
      roadmap: "Roteiro",
      waitlist: "Lista de espera",
    },
    tickerLabel: "Faixa ilustrativa. Estes números são amostra, não cotação ao vivo.",
    ticker: [
      { text: "ILUSTRATIVO", tone: "neutral" },
      { text: "EXEMPLO YES 0.64", tone: "yes" },
      { text: "EXEMPLO NO 0.36", tone: "no" },
      { text: "REGRA AO LADO DO PREÇO", tone: "neutral" },
      { text: "SÓ PAPER", tone: "neutral" },
      { text: "NÃO É COTAÇÃO", tone: "neutral" },
      { text: "FONTE DE EXEMPLO", tone: "neutral" },
      { text: "SEM ORDEM REAL", tone: "neutral" },
    ],
    hero: {
      mark: "Tradyn",
      titleLead: "Polymarket, com as regras",
      titleEm: "à vista.",
      sub: "Motor open source de regras, custo quase zero, cada mercado com sua regra de resolução ao lado do preço.",
      github: "GitHub",
      waitlist: "Lista de espera",
      x: "X @matheus_no_x",
    },
    panel: {
      desk: "Mesa Tradyn",
      badge: "Ilustrativo",
      market: "Mercado de exemplo",
      question: "O evento de exemplo resolve Yes?",
      price: "Preço",
      yes: "YES",
      no: "NO",
      yesPrice: "0.64",
      noPrice: "0.36",
      sample: "Números de amostra. Não é cotação.",
      ruleLabel: "Regra de resolução",
      rule: "Só exemplo. Este mercado resolve Yes se a fonte oficial de exemplo registrar o evento de exemplo como Yes no prazo de exemplo. Qualquer outro registro resolve No.",
      sourceLabel: "Fonte oficial",
      source: "Fonte oficial de exemplo",
      orderLabel: "Ordem",
      order: "Amostra, em paper. Estratégia: convergência. Preço: 0.64. A nota diria que a regra acima é o que permitiu a ordem. Isto não é uma ordem real.",
    },
    problem: {
      index: "01",
      kicker: "O problema",
      title: "Milhares de mercados. A regra é a parte que some.",
      items: [
        {
          index: "01",
          title: "Livro cheio",
          body: "Milhares de mercados na mesma tela.",
        },
        {
          index: "02",
          title: "Regras escondidas",
          body: "A regra de resolução fica atrás de cliques a mais.",
        },
        {
          index: "03",
          title: "70%",
          body: "das carteiras perdem nos mercados curtos de cripto.",
        },
      ],
    },
    how: {
      index: "02",
      kicker: "Como funciona",
      title: "Cinco estratégias de regra. Paper primeiro. Cada ordem explicada.",
      lead: "O ciclo lê o book, confere a regra e escreve o motivo ao lado do preço. Ordem real só quando você arma.",
      strategyLabel: "Estratégias de regra",
      strategies: [
        {
          name: "Arbitragem",
          body: "Compra YES e NO quando as duas asks, com as taxas, somam menos que o alvo.",
        },
        {
          name: "Queda brusca",
          body: "Compra a queda e faz hedge do outro lado.",
        },
        {
          name: "Market making",
          body: "Cotação dos dois lados, maker primeiro.",
        },
        {
          name: "Convergência",
          body: "Opera a faixa de alta probabilidade só quando o filtro de edge passa.",
        },
        {
          name: "Copiar baleia",
          body: "Copia endereços listados, com filtro. Desligada até você ativar.",
        },
      ],
      facts: [
        {
          label: "Paper trading",
          body: "Paper é o padrão. A ordem real espera você armar.",
        },
        {
          label: "Explicação de cada ordem",
          body: "Estratégia, preço e a regra que permitiu a ordem ficam junto do registro.",
        },
        {
          label: "Checagem de geoblock",
          body: "Sem ordem nova se a região estiver bloqueada, ou se a checagem falhar.",
        },
        {
          label: "Grok opcional",
          body: "O módulo fica desligado até você ativar. Não abre uma ordem sozinho.",
        },
      ],
    },
    difference: {
      index: "03",
      kicker: "Por que é diferente",
      title: "O código é aberto, o caminho dá para auditar, e a carteira fica com você.",
      items: [
        {
          index: "01",
          title: "Open source",
          body: "Os maiores builders mantêm o código fechado. Este está no repositório.",
        },
        {
          index: "02",
          title: "Auditável",
          body: "Dá para ler a regra, o tamanho e a trava antes de existir uma ordem.",
        },
        {
          index: "03",
          title: "Não custodial",
          body: "A carteira é sempre do usuário.",
        },
        {
          index: "04",
          title: "Grok Build",
          body: "Feito com o Grok Build.",
        },
      ],
    },
    plans: {
      index: "04",
      kicker: "Planos",
      title: "Self-host de graça. A mesa é uma escolha.",
      lead: "O open source é o produto. A mesa hospedada põe a regra ao lado do preço. O Pro ainda não está à venda.",
      items: [
        {
          name: "Open source",
          price: "Grátis",
          period: "self-host",
          status: "Disponível",
          points: ["O repositório", "Você roda", "Paper por padrão"],
          cta: "github",
          ctaLabel: "GitHub",
        },
        {
          name: "Tradyn Free",
          price: "Grátis",
          period: "a mesa",
          status: "Lista de espera",
          points: ["Regras de resolução ao lado do mercado", "Análise dos mercados"],
          cta: "waitlist",
          ctaLabel: "Lista de espera",
        },
        {
          name: "Tradyn Pro",
          price: "US$ 19",
          period: "/ mês",
          status: "Em breve",
          points: ["Alertas", "Estratégias afinadas", "Placar"],
          cta: "soon",
          ctaLabel: "Em breve",
        },
      ],
      feeLabel: "Taxa de builder",
      feeValue: "0,5%",
      fee: "Transparente, de até 0,5% por ordem feita pelo site. A taxa aparece antes da ordem.",
    },
    roadmap: {
      index: "05",
      kicker: "Roteiro",
      title: "O placar público, depois os alertas.",
      lead: "Nada disto está no ar como produto hospedado. A ordem abaixo é a sequência.",
      planned: "Previsto",
      items: [
        {
          name: "Placar público",
          body: "Um quadro que qualquer pessoa lê.",
        },
        {
          name: "Regras de resolução de todos os mercados",
          body: "A regra ao lado do preço, no livro inteiro.",
        },
        {
          name: "Alertas",
          body: "Um aviso quando uma regra que você segue muda de estado.",
        },
        {
          name: "Tradyn Pro",
          body: "Alertas, estratégias afinadas e o placar. US$ 19 por mês, quando abrir.",
        },
      ],
    },
    waitlist: {
      index: "06",
      kicker: "Lista de espera",
      title: "Entre na lista.",
      body: "O botão abre um issue no GitHub com o título Waitlist. Escreva seu nome e um contato. Esse é o formulário inteiro.",
      cta: "Lista de espera",
    },
    footer: {
      advice: "Não é conselho financeiro.",
      profit: "Sem promessa de lucro.",
      geo: "Respeite o geoblock da Polymarket.",
      by: "by",
      brand: "Odysseus IA",
    },
  },
};
