import { useEffect, useState, type FormEvent } from "react";
import type { PlanId } from "../config/pricing";
import { money } from "../format";
import { useI18n } from "../i18n";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";
import { Nav } from "./Nav";

interface Registration {
  id: number;
  plan_id: PlanId;
  price_paid: number;
  from_wallet: string;
  status: "pendente" | "ativo" | "expirado" | "recusado";
  starts_at: string | null;
  expires_at: string | null;
  license_key: string | null;
}

interface Me {
  email: string | null;
  download: boolean;
  csrf: string;
  registrations: Registration[];
}

export function ClientPage() {
  const { t, lang } = useI18n();
  const { openBuy } = useBuy();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    fetch("/api/client/me.php", { credentials: "include" })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error("me"))))
      .then((data: Me & { ok?: boolean }) => {
        if (data.ok) setMe(data);
      })
      .catch(() => {
        /* sem sessão */
      });
  }, []);

  async function enter(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login.php", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        setError(t.client.err);
        return;
      }
      const next = await fetch("/api/client/me.php", { credentials: "include" });
      const data = (await next.json()) as Me & { ok?: boolean };
      if (data.ok) setMe(data);
    } catch {
      setError(t.client.err);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (!me) return;
    await fetch("/api/auth/logout.php", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": me.csrf },
    });
    setMe(null);
  }

  return (
    <>
      <Nav />
      <main className="page wrap" id="main">
        <h1 className="serif">{t.client.title}</h1>
        <p className="lead">{t.client.lead}</p>
        {me ? (
          <div className="stack">
            <button className="ghost" type="button" onClick={logout}>
              {t.client.logout}
            </button>
            {me.registrations.length === 0 ? <p>{t.client.empty}</p> : null}
            {me.registrations.map((row) => (
              <article className="card" key={row.id}>
                <h2>
                  {t.client.plan} {row.plan_id}
                </h2>
                <p>
                  {t.client.status[row.status]} · {t.client.paid} {money(row.price_paid, lang)}
                </p>
                <p>
                  {t.client.start}: {row.starts_at ?? "-"}
                </p>
                <p>
                  {t.client.end}: {row.expires_at ?? "-"}
                </p>
                {row.license_key ? (
                  <p>
                    {t.client.license}: {row.license_key}{" "}
                    <button
                      className="ghost"
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(row.license_key ?? "").then(() => setCopied(row.license_key ?? ""));
                      }}
                    >
                      {copied === row.license_key ? t.client.copied : t.client.copy}
                    </button>
                  </p>
                ) : null}
                {row.status === "ativo" && me.download ? (
                  <p>
                    <a href="/api/client/download.php">{t.client.download}</a>
                  </p>
                ) : (
                  <p className="meta-line">{t.client.noPackage}</p>
                )}
                <button className="btn" type="button" onClick={() => openBuy(row.plan_id, row.from_wallet)}>
                  {t.client.renew}
                </button>
              </article>
            ))}
            <section>
              <h2>{t.client.installTitle}</h2>
              <ol>
                {t.client.install.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ol>
            </section>
          </div>
        ) : (
          <form className="stack narrow" onSubmit={enter}>
            <label>
              {t.client.email}
              <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required />
            </label>
            <label>
              {t.client.password}
              <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required />
            </label>
            {error ? (
              <p className="err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn" type="submit" disabled={busy}>
              {busy ? t.client.entering : t.client.enter}
            </button>
            <button className="ghost" type="button" onClick={() => navigate("/")}>
              {t.buy.close}
            </button>
          </form>
        )}
      </main>
    </>
  );
}
