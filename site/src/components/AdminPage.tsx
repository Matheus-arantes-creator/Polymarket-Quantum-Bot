import { useEffect, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { Logo } from "./Nav";

interface Row {
  id: number;
  email: string | null;
  plan_id: string;
  price_paid: number;
  is_founder: boolean;
  tx_hash: string;
  tx_url: string;
  from_wallet: string;
  x_handle: string | null;
  status_view: string;
  created_at: string;
  privy_user_id: string | null;
}

interface PlanEdit {
  id: string;
  price_full: string;
  price_founder: string;
}

export function AdminPage() {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [otpauth, setOtpauth] = useState("");
  const [qr, setQr] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [csrf, setCsrf] = useState("");
  const [admin, setAdmin] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [wallet, setWallet] = useState("");
  const [total, setTotal] = useState("20");
  const [left, setLeft] = useState("20");
  const [active, setActive] = useState(true);
  const [plans, setPlans] = useState<PlanEdit[]>([]);
  const [payRows, setPayRows] = useState<{ id: number; plan_id: string; price_usdc: string; status: string; tx_url: string; email: string | null }[]>([]);
  const [list, setList] = useState<{ email: string; language: string; origin: string; status: string; consent: number }[]>([]);
  const [listTotal, setListTotal] = useState(0);
  const [listFilter, setListFilter] = useState("");
  const [campSubject, setCampSubject] = useState("");
  const [campBody, setCampBody] = useState("");
  const [campLang, setCampLang] = useState("pt");

  async function load(nextStatus = status, token = csrf) {
    const query = nextStatus ? `?status=${encodeURIComponent(nextStatus)}` : "";
    const response = await fetch(`/api/admin/registrations.php${query}`, { credentials: "include" });
    if (!response.ok) return;
    const data = (await response.json()) as { registrations: Row[]; csrf?: string };
    setRows(data.registrations);
    if (data.csrf) setCsrf(data.csrf);
    void token;
  }

  useEffect(() => {
    fetch("/api/admin/session.php", { credentials: "include" })
      .then((response) => response.json())
      .then(async (data: { admin?: boolean; csrf?: string }) => {
        if (!data.admin || !data.csrf) return;
        setAdmin(true);
        setCsrf(data.csrf);
        await load("", data.csrf);
        await loadSettings();
        await loadPay(data.csrf);
        await loadList("", data.csrf);
      })
      .catch(() => {
        /* sem sessão */
      });
    // carga inicial só no mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadPay(token = csrf) {
    const response = await fetch("/api/admin/orders.php", { credentials: "include" });
    if (!response.ok) return;
    const data = (await response.json()) as { orders: { id: number; plan_id: string; price_usdc: string; status: string; tx_url: string; email: string | null }[]; csrf?: string };
    setPayRows(data.orders);
    if (data.csrf) setCsrf(data.csrf);
    void token;
  }

  async function loadList(status = listFilter, token = csrf) {
    const query = status ? `?status=${encodeURIComponent(status)}` : "";
    const response = await fetch(`/api/admin/mail.php${query}`, { credentials: "include" });
    if (!response.ok) return;
    const data = (await response.json()) as { total: number; subscribers: { email: string; language: string; origin: string; status: string; consent: number }[]; csrf?: string };
    setList(data.subscribers);
    setListTotal(data.total);
    if (data.csrf) setCsrf(data.csrf);
    void token;
  }

  async function loadSettings() {
    const response = await fetch("/api/admin/settings.php", { credentials: "include" });
    if (!response.ok) return;
    const data = (await response.json()) as {
      settings: Record<string, string>;
      plans: { id: string; price_full: string; price_founder: string | null }[];
    };
    setWallet(data.settings.receiving_wallet ?? "");
    setTotal(data.settings.founder_slots_total ?? "20");
    setLeft(data.settings.founder_slots_left ?? "20");
    setActive(data.settings.founder_active === "1");
    setPlans(
      data.plans.map((plan) => ({
        id: plan.id,
        price_full: String(plan.price_full),
        price_founder: plan.price_founder == null ? "" : String(plan.price_founder),
      })),
    );
  }

  useEffect(() => {
    if (!otpauth) {
      setQr("");
      return;
    }
    let stop = false;
    QRCode.toDataURL(otpauth, { margin: 1, width: 220 })
      .then((url) => {
        if (!stop) setQr(url);
      })
      .catch(() => {
        if (!stop) setQr("");
      });
    return () => {
      stop = true;
    };
  }, [otpauth]);

  async function enter(event: FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/login.php", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, code }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      csrf?: string;
      error?: string;
      setup?: boolean;
      otpauth_url?: string;
      recovery_codes?: string[];
    };
    if (data.setup && data.otpauth_url) {
      setOtpauth(data.otpauth_url);
      setCodes(data.recovery_codes ?? []);
      return;
    }
    if (!response.ok || !data.csrf) {
      const fail = data.error === "bloqueado"
        ? "Bloqueado por 15 min."
        : data.error === "codigo"
          ? "Código não confere."
          : "Senha não confere.";
      setError(fail);
      return;
    }
    setAdmin(true);
    setCsrf(data.csrf);
    setPassword("");
    setCode("");
    setOtpauth("");
    setCodes([]);
    await load("", data.csrf);
    await loadSettings();
    await loadPay(data.csrf);
    await loadList("", data.csrf);
  }

  async function post(url: string, body: unknown) {
    const response = await fetch(url, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      setError("A ação não foi aceita.");
      return;
    }
    setError("");
    await load();
  }

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    await post("/api/admin/settings.php", {
      receiving_wallet: wallet,
      founder_slots_total: Number(total),
      founder_slots_left: Number(left),
      founder_active: active,
      plans: plans.map((plan) => ({
        id: plan.id,
        price_full: Number(plan.price_full),
        price_founder: plan.price_founder === "" ? null : Number(plan.price_founder),
      })),
    });
    await loadSettings();
  }

  return (
    <>
      <header className="nav">
        <Logo />
      </header>
      <main className="page wrap" id="main">
        <h1 className="serif">Admin</h1>
        {!admin ? (
          <form className="stack narrow" onSubmit={enter}>
            <label>
              Senha
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" />
            </label>
            <label>
              Código
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(event) => setCode(event.target.value)}
              />
            </label>
            {qr ? <img src={qr} alt="" width={220} height={220} /> : null}
            {otpauth && !qr ? <p className="err">Não foi possível gerar o QR.</p> : null}
            {codes.length > 0 ? (
              <div>
                <p>Guarde estes códigos de recuperação. Eles aparecem uma vez.</p>
                <ul>
                  {codes.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {error ? <p className="err">{error}</p> : null}
            <button className="btn" type="submit">
              Entrar
            </button>
          </form>
        ) : (
          <div className="stack">
            <div className="filters">
              {["", "pendente", "ativo", "recusado", "expirado"].map((item) => (
                <button
                  key={item || "todos"}
                  className={status === item ? "ghost on" : "ghost"}
                  type="button"
                  onClick={() => {
                    setStatus(item);
                    void load(item);
                  }}
                >
                  {item || "todos"}
                </button>
              ))}
            </div>
            {error ? <p className="err">{error}</p> : null}
            {rows.map((row) => (
              <article className="card" key={row.id}>
                <h2>
                  #{row.id} {row.plan_id} · {row.status_view}
                </h2>
                <p>
                  {row.price_paid} USDC {row.is_founder ? "· fundador" : ""}
                </p>
                <p>{row.from_wallet}</p>
                <p>{row.email ?? "sem e-mail"} · @{row.x_handle}</p>
                {row.privy_user_id ? (
                  <p className="meta-line">privy: {row.privy_user_id}</p>
                ) : (
                  <p className="meta-line">privy: -</p>
                )}
                {row.tx_url ? (
                  <p>
                    <a href={row.tx_url} target="_blank" rel="noreferrer">
                      Polygonscan
                    </a>
                  </p>
                ) : null}
                {row.status_view === "pendente" ? (
                  <div className="hero-actions">
                    <button className="btn" type="button" onClick={() => post("/api/admin/activate.php", { id: row.id })}>
                      Ativar
                    </button>
                    <input value={note} onChange={(event) => setNote(event.target.value)} placeholder="motivo" />
                    <button className="ghost" type="button" onClick={() => post("/api/admin/refuse.php", { id: row.id, note })}>
                      Recusar
                    </button>
                  </div>
                ) : null}
              </article>
            ))}
            <section className="stack">
              <h2>Pagamentos</h2>
              {payRows.map((row) => (
                <article className="card" key={`pay-${row.id}`}>
                  <h3>#{row.id} {row.plan_id} · {row.status}</h3>
                  <p>{row.price_usdc} USDC · {row.email ?? "sem e-mail"}</p>
                  {row.tx_url ? <p><a href={row.tx_url}>Polygonscan</a></p> : null}
                  {row.status === "analise" || row.status === "pendente" ? (
                    <div className="hero-actions">
                      <button className="btn" type="button" onClick={() => { void post("/api/admin/orders.php", { id: row.id, mode: "ativar" }).then(() => loadPay()); }}>Ativar</button>
                      <button className="ghost" type="button" onClick={() => { void post("/api/admin/orders.php", { id: row.id, mode: "ativar", plan_id: "7d" }).then(() => loadPay()); }}>Ativar como 7d</button>
                      <button className="ghost" type="button" onClick={() => { void post("/api/admin/orders.php", { id: row.id, mode: "reembolso" }).then(() => loadPay()); }}>Marcar para reembolso</button>
                    </div>
                  ) : null}
                </article>
              ))}
            </section>
            <section className="stack">
              <h2>Lista</h2>
              <p>{listTotal} inscritos</p>
              <div className="filters">
                {["", "ativo", "pendente", "descadastrado"].map((item) => (
                  <button key={item || "todos"} className={listFilter === item ? "ghost on" : "ghost"} type="button" onClick={() => { setListFilter(item); void loadList(item); }}>
                    {item || "todos"}
                  </button>
                ))}
                <a className="ghost" href="/api/admin/mail.php" onClick={(event) => { event.preventDefault(); void fetch("/api/admin/mail.php", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ action: "csv" }) }).then((response) => response.blob()).then((blob) => {
                  const url = URL.createObjectURL(blob);
                  const link = document.createElement("a");
                  link.href = url;
                  link.download = "lista.csv";
                  link.click();
                  URL.revokeObjectURL(url);
                }); }}>CSV</a>
              </div>
              {list.map((person) => (
                <p key={person.email}>{person.email} · {person.language} · {person.origin} · {person.status}</p>
              ))}
              <form className="stack" onSubmit={(event) => {
                event.preventDefault();
                void post("/api/admin/mail.php", { subject: campSubject, body: campBody, language: campLang, test_only: true }).then(() => loadList());
              }}>
                <h3>Campanha</h3>
                <input value={campSubject} onChange={(event) => setCampSubject(event.target.value)} placeholder="assunto" required />
                <textarea value={campBody} onChange={(event) => setCampBody(event.target.value)} placeholder="texto" required />
                <select value={campLang} onChange={(event) => setCampLang(event.target.value)}>
                  <option value="pt">pt</option>
                  <option value="es">es</option>
                  <option value="en">en</option>
                </select>
                <button className="ghost" type="submit">Enviar teste para o admin</button>
                <button className="btn" type="button" onClick={() => { void post("/api/admin/mail.php", { subject: campSubject, body: campBody, language: campLang, test_only: false }); }}>Enviar para a lista</button>
              </form>
            </section>
            <form className="stack" onSubmit={saveSettings}>
              <h2>Preços e vagas</h2>
              <label>
                Carteira de recebimento
                <input value={wallet} onChange={(event) => setWallet(event.target.value)} />
              </label>
              <label>
                Vagas totais
                <input value={total} onChange={(event) => setTotal(event.target.value)} />
              </label>
              <label>
                Vagas restantes
                <input value={left} onChange={(event) => setLeft(event.target.value)} />
              </label>
              <label>
                <span>Fundador ativo</span>
                <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
              </label>
              {plans.map((plan, index) => (
                <div className="card" key={plan.id}>
                  <strong>{plan.id}</strong>
                  <label>
                    Cheio
                    <input
                      value={plan.price_full}
                      onChange={(event) => {
                        const next = [...plans];
                        next[index] = { ...plan, price_full: event.target.value };
                        setPlans(next);
                      }}
                    />
                  </label>
                  <label>
                    Fundador
                    <input
                      value={plan.price_founder}
                      onChange={(event) => {
                        const next = [...plans];
                        next[index] = { ...plan, price_founder: event.target.value };
                        setPlans(next);
                      }}
                    />
                  </label>
                </div>
              ))}
              <button className="btn" type="submit">
                Salvar
              </button>
            </form>
          </div>
        )}
      </main>
    </>
  );
}
