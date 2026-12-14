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
  paperSeal: string;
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
    ctaStart: string;
    ctaBots: string;
    pnlLabel: string;
    pnlRealized: string;
    pnlOpen: string;
    pnlSince: string;
    pnlIllustrative: string;
    pnlWarning: string;
    pnlDisconnected: string;
    missingPrivy: string;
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
    yes: string;
    no: string;
    volume: string;
    delta: string;
    windows: { "5m": string; "15m": string; "1h": string };
  };
  pain: {
    index: string;
    title: string;
    lead: string;
    items: readonly [
      { title: string; body: string },
      { title: string; body: string },
      { title: string; body: string },
    ];
    answer: string;
    cta: string;
  };
  bots: {
    index: string;
    title: string;
    lead: string;
    badge1d: string;
    badgeFull: string;
    cta: string;
  };
  comparison: {
    index: string;
    title: string;
    lead: string;
    colTradyn: string;
    colManual: string;
    colTelegram: string;
    rowSecurity: string;
    row24h: string;
    rowPrice: string;
    rowInstall: string;
    tradynSecurity: string;
    manualSecurity: string;
    telegramSecurity: string;
    tradyn24h: string;
    manual24h: string;
    telegram24h: string;
    tradynPrice: string;
    manualPrice: string;
    telegramPrice: string;
    tradynInstall: string;
    manualInstall: string;
    telegramInstall: string;
    cta: string;
  };
  how: {
    index: string;
    title: string;
    lead: string;
    steps: readonly [Step, Step, Step, Step];
    cta: string;
  };
  security: {
    index: string;
    title: string;
    lead: string;
    items: readonly [string, string, string, string];
    policyNote: string;
    cta: string;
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
    perDay: string;
    buy: string;
    fee: string;
    badge1d: string;
    badgeFull: string;
    cta: string;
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
    warnNotReal: string;
    from: string;
    fromEmbedded: string;
    fromExternal: string;
    hash: string;
    x: string;
    send: string;
    sending: string;
    success: string;
    reserve: string;
    close: string;
    errInvalid: string;
    errDup: string;
    errRate: string;
    errServer: string;
    errPlan: string;
    payUsdc: string;
    payCard: string;
    confirming: string;
    active: string;
    review: string;
    partner: string;
    offers: string;
    creating: string;
    expired: string;
    waitingBalance: string;
    login: string;
  };
  faq: {
    index: string;
    title: string;
    items: readonly [Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa, Qa];
  };
  footer: { brand: string; x: string; news: string; newsBtn: string; newsOk: string };
  client: {
    title: string;
    lead: string;
    loginPrompt: string;
    logout: string;
    err: string;
    empty: string;
    plan: string;
    paid: string;
    start: string;
    end: string;
    renew: string;
    status: { pendente: string; ativo: string; expirado: string; recusado: string };
    authTitle: string;
    authBtn: string;
    authRevokeBtn: string;
    authDesc: string;
    authFail: string;
    authRevokeFail: string;
    authNoPolicyTitle: string;
    authNoPolicyDesc: string;
    robotsTitle: string;
    robotsLocked: string;
    robotsLockedBy: string;
    preset: string;
    presetConservador: string;
    presetModerado: string;
    stopDaily: string;
    maxOrder: string;
    maxPosition: string;
    save: string;
    saving: string;
    modeTitle: string;
    modePaper: string;
    modeReal: string;
    modeRealUnavailable: string;
    positionsTitle: string;
    ordersTitle: string;
    pnlTitle: string;
    pnlSince: string;
    pnlRealized: string;
    pnlOpen: string;
    pnlWarning: string;
    pnlIllustrative: string;
    activityTitle: string;
    stopAll: string;
    disconnected: string;
    copy: string;
    copied: string;
    watching: string;
    book: string;
    decisions: string;
    noDecision: string;
  };
}
