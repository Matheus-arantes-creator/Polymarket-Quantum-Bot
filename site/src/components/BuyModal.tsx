import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { shown, useCatalog } from "../catalog";
import type { PlanId } from "../config/pricing";
import { money } from "../format";
import { useI18n } from "../i18n";

interface Request {
  planId: PlanId;
  wallet: string;
}

interface BuyApi {
  openBuy: (planId: PlanId, wallet?: string) => void;
  close: () => void;
}

const BuyContext = createContext<BuyApi | null>(null);

export function useBuy(): BuyApi {
  const value = useContext(BuyContext);
  if (!value) throw new Error("useBuy outside provider");
  return value;
}

const WALLET_RE = /^0x[a-fA-F0-9]{40}$/;
const HASH_RE = /^0x[a-fA-F0-9]{64}$/;
const X_RE = /^@?[A-Za-z0-9_]{1,15}$/;

export function BuyProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  return (
    <BuyContext.Provider
      value={{
        openBuy: (planId, wallet = "") => setRequest({ planId, wallet }),
        close: () => setRequest(null),
      }}
    >
      {children}
      {request ? <BuyModal request={request} onClose={() => setRequest(null)} /> : null}
    </BuyContext.Provider>
  );
}

function BuyModal({ request, onClose }: { request: Request; onClose: () => void }) {
  const { t, lang } = useI18n();
  const catalog = useCatalog();
  const plan = catalog.plans.find((item) => item.id === request.planId) ?? catalog.plans[0];
  const price = plan ? shown(plan, catalog) : null;
  const receive = catalog.wallet;
  const receiveOk = WALLET_RE.test(receive);
  const [from, setFrom] = useState(request.wallet);
  const [hash, setHash] = useState("");
  const [handle, setHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [hp, setHp] = useState("");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!receiveOk) {
      setQr("");
      return;
    }
    let stop = false;
    import("qrcode")
      .then(({ toDataURL }) =>
        toDataURL(receive, {
          margin: 1,
          width: 220,
          color: { dark: "#050D15", light: "#F4EBDD" },
        }),
      )
      .then((url) => {
        if (!stop) setQr(url);
      })
      .catch(() => {
        if (!stop) setQr("");
      });
    return () => {
      stop = true;
    };
  }, [receive, receiveOk]);

  if (!plan || !price) return null;

  async function connect() {
    const eth = window.ethereum;
    if (!eth) {
      setNote(t.buy.noInject);
      return;
    }
    try {
      const accounts = await eth.request({ method: "eth_requestAccounts" });
      if (accounts[0]) setFrom(accounts[0]);
    } catch {
      setNote(t.buy.noInject);
    }
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(receive);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    const mail = email.trim();
    const valid =
      WALLET_RE.test(from.trim()) &&
      HASH_RE.test(hash.trim()) &&
      X_RE.test(handle.trim()) &&
      (mail === "" || (mail.includes("@") && (password === "" || password.length >= 8))) &&
      !(password !== "" && mail === "");
    if (!valid) {
      setError(t.buy.errInvalid);
      return;
    }
    setSending(true);
    try {
      const response = await fetch("/api/register.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_id: plan.id,
          from_wallet: from.trim(),
          tx_hash: hash.trim(),
          x_handle: handle.trim(),
          email: mail,
          password,
          website: hp,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!response.ok || !data.ok) {
        const code = data.error;
        setError(
          code === "hash_duplicado"
            ? t.buy.errDup
            : code === "rate"
              ? t.buy.errRate
              : code === "email_em_uso"
                ? t.buy.errEmail
                : code === "plano"
                  ? t.buy.errPlan
                  : code === "invalido"
                    ? t.buy.errInvalid
                    : t.buy.errServer,
        );
        return;
      }
      setDone(true);
    } catch {
      setError(t.buy.errServer);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-back" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="buy-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="buy-title">{t.buy.title}</h2>
        {done ? (
          <>
            <p className="ok">{t.buy.success}</p>
            <p>
              {t.buy.reserve}{" "}
              <a href="https://x.com/matheus_no_x">@matheus_no_x</a>
            </p>
            <button className="btn" type="button" onClick={onClose}>
              {t.buy.close}
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            <p>
              {t.buy.amount}: {money(price.amount, lang)}
            </p>
            <p>
              {t.buy.network}: Polygon
            </p>
            <p>
              {t.buy.address}: <strong>{receive}</strong>
            </p>
            {receiveOk && qr ? <img className="qr" src={qr} alt="" /> : null}
            <button className="ghost" type="button" onClick={copyAddress}>
              {copied ? t.buy.copied : t.buy.copy}
            </button>
            <p className="warn">{t.buy.usdc}</p>
            {!receiveOk ? <p className="warn">{t.buy.missingWallet}</p> : null}
            <label>
              {t.buy.from}
              <input value={from} onChange={(event) => setFrom(event.target.value)} autoComplete="off" required />
            </label>
            <button className="ghost" type="button" onClick={connect}>
              {t.buy.connect}
            </button>
            {note ? <p>{note}</p> : null}
            <label>
              {t.buy.hash}
              <input value={hash} onChange={(event) => setHash(event.target.value)} autoComplete="off" required />
            </label>
            <label>
              {t.buy.x}
              <input value={handle} onChange={(event) => setHandle(event.target.value)} autoComplete="off" required />
            </label>
            <label>
              {t.buy.email}
              <input value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
            </label>
            <label>
              {t.buy.password}
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
              />
            </label>
            <p className="meta-line">{t.buy.passwordHint}</p>
            <div className="hp" aria-hidden="true">
              <label>
                website
                <input
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={hp}
                  onChange={(event) => setHp(event.target.value)}
                />
              </label>
            </div>
            {error ? (
              <p className="err" role="alert">
                {error}
              </p>
            ) : null}
            <button className="btn block" type="submit" disabled={sending}>
              {sending ? t.buy.sending : t.buy.send}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
