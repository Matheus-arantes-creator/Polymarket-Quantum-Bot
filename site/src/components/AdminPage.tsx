import { useEffect, useState, type FormEvent } from "react";
import { Nav } from "./Nav";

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
  const [csrf, setCsrf] = useState("");
  const [admin, setAdmin] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [wallet, setWallet] = useState("SUA_CARTEIRA");
  const [total, setTotal] = useState("20");
  const [left, setLeft] = useState("20");
  const [active, setActive] = useState(true);
  const [plans, setPlans] = useState<PlanEdit[]>([]);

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
      })
      .catch(() => {
        /* sem sessão */
      });
    // carga inicial só no mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadSettings() {
    const response = await fetch("/api/admin/settings.php", { credentials: "include" });
    if (!response.ok) return;
    const data = (await response.json()) as {
      settings: Record<string, string>;
      plans: { id: string; price_full: string; price_founder: string | null }[];
    };
    setWallet(data.settings.receiving_wallet ?? "SUA_CARTEIRA");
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

  async function enter(event: FormEvent) {
    event.preventDefault();
    setError("");
    const response = await fetch("/api/admin/login.php", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    const data = (await response.json().catch(() => ({}))) as { ok?: boolean; csrf?: string; error?: string };
    if (!response.ok || !data.csrf) {
      setError(data.error === "bloqueado" ? "Bloqueado por 15 min." : "Senha não confere.");
      return;
    }
    setAdmin(true);
    setCsrf(data.csrf);
    setPassword("");
    await load("", data.csrf);
    await loadSettings();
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
      <Nav />
      <main className="page wrap" id="main">
        <h1 className="serif">Admin</h1>
        {!admin ? (
          <form className="stack narrow" onSubmit={enter}>
            <label>
              Senha
              <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </label>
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
