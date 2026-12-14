export type Lang = "pt" | "es" | "en";

export interface Step {
  title: string;
  body: string;
}

export interface Qa {
  q: string;
  a: string;
}

export interface Msg {
  skip: string;
  metaTitle: string;
  metaDescription: string;
  nav: {
    markets: string;
    bots: string;
    plans: string;
    how: string;
    faq: string;
    client: string;
    subscribe: string;
    menu: string;
    close: string;
  };
  hero: {
    kicker: string;
    title: string;
    subtitle: string;
    plans: string;
    bots: string;
    seal: string;
  };
  markets: {
    index: string;
    title: string;
    lead: string;
    up: string;
    down: string;
    bid: string;
    ask: string;
    liquidity: string;
    ends: string;
    open: string;
    updated: string;
    illustrative: string;
    loading: string;
    empty: string;
    sample: string;
    windows: { "5m": string; "15m": string; "1h": string };
  };
  bots: {
    index: string;
    title: string;
    lead: string;
    all: string;
    free: string;
    pro: string;
  };
  how: {
    index: string;
    title: string;
    lead: string;
    steps: readonly [Step, Step, Step, Step];
  };
  plans: {
    index: string;
    title: string;
    lead: string;
    promo: string;
    bestValue: string;
    founderNote: string;
    slots: string;
    day: string;
    days: string;
    buy: string;
    fee: string;
  };
  risk: string;
  buy: {
    title: string;
    amount: string;
    network: string;
    address: string;
    copy: string;
    copied: string;
    usdc: string;
    missingWallet: string;
    from: string;
    connect: string;
    noInject: string;
    hash: string;
    x: string;
    email: string;
    password: string;
    passwordHint: string;
    send: string;
    sending: string;
    success: string;
    reserve: string;
    close: string;
    errInvalid: string;
    errDup: string;
    errRate: string;
    errEmail: string;
    errServer: string;
    errPlan: string;
  };
  faq: {
    index: string;
    title: string;
    items: readonly [Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa];
  };
  footer: { brand: string; x: string };
  client: {
    title: string;
    lead: string;
    email: string;
    password: string;
    enter: string;
    entering: string;
    logout: string;
    err: string;
    empty: string;
    plan: string;
    paid: string;
    start: string;
    end: string;
    license: string;
    copy: string;
    copied: string;
    download: string;
    renew: string;
    noPackage: string;
    installTitle: string;
    install: readonly [string, string, string, string];
    status: { pendente: string; ativo: string; expirado: string; recusado: string };
  };
}
