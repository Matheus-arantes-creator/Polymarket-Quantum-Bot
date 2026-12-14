import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { shown, useCatalog } from "../catalog";
import type { PlanId } from "../config/pricing";
import { money } from "../format";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { PayActions } from "./PayActions";
import { PrivyWalletPicker } from "./PrivyWalletPicker";

interface Request {
  planId: PlanId;
  wallet?: string;
}

interface BuyApi {
  openBuy: (planId: PlanId, wallet?: string) => void;
  close: () => void;
}

interface OrderView {
  order_id: string;
  price_usdc: string;
  from_wallet: string;
  receiving_wallet: string;
  usdc: string;
  status: string;
  expires_at?: string;
  balance_units?: string | null;
}

const BuyContext = createContext<BuyApi | null>(null);
const WALLET_RE = /^0x[a-fA-F0-9]{40}$/;

export function useBuy(): BuyApi {
  const value = useContext(BuyContext);
  if (!value) throw new Error("useBuy outside provider");
  return value;
}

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
  const [plainFrom, setPlainFrom] = useState(request.wallet ?? "");
  const [embeddedAddress, setEmbeddedAddress] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [csrf, setCsrf] = useState("");
  const [useExternal, setUseExternal] = useState(false);
  const [externalFrom, setExternalFrom] = useState("");
  const [offers, setOffers] = useState(false);
  const [hp, setHp] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [order, setOrder] = useState<OrderView | null>(null);
  const [cardArmed, setCardArmed] = useState(false);
  const [phase, setPhase] = useState("");

  const effectiveFrom = PRIVY_ENABLED
    ? (useExternal ? externalFrom : (embeddedAddress ?? externalFrom))
    : plainFrom;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!order || order.status === "ativo" || order.status === "analise" || order.status === "expirado") return;
    const timer = window.setInterval(() => {
      void fetch(`/api/orders.php?id=${encodeURIComponent(order.order_id)}`, { credentials: "include" })
        .then((response) => response.json())
        .then((data: OrderView & { status?: string; balance_units?: string | null }) => {
          if (!data || typeof data.status !== "string") return;
          setOrder((prev) => prev ? { ...prev, ...data, status: data.status ?? prev.status } : prev);
          if (data.status === "ativo") {
            setPhase("ativo");
            window.setTimeout(() => navigate("/cliente"), 600);
          } else if (data.status === "analise") {
            setPhase("analise");
          } else if (data.status === "confirmando") {
            setPhase("confirmando");
          }
        })
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [order]);

  if (!plan || !price) return null;

  async function reserve() {
    setError("");
    const wallet = effectiveFrom.trim();
    if (!WALLET_RE.test(wallet)) {
      setError(t.buy.errInvalid);
      return;
    }
    setSending(true);
    try {
      let token = csrf;
      if (PRIVY_ENABLED && accessToken) {
        const auth = await fetch("/api/auth/privy.php", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ access_token: accessToken, embedded_wallet: embeddedAddress }),
        });
        const authData = (await auth.json().catch(() => ({}))) as { csrf?: string };
        if (authData.csrf) {
          token = authData.csrf;
          setCsrf(authData.csrf);
        }
      }
      const response = await fetch("/api/orders.php", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "X-CSRF-Token": token } : {}),
        },
        body: JSON.stringify({
          plan_id: plan.id,
          from_wallet: wallet,
          language: lang,
          offers_opt_in: offers,
          website: hp,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; order?: OrderView };
      if (!response.ok || !data.order) {
        setError(data.error === "login" ? t.buy.login : t.buy.errServer);
        return;
      }
      setOrder(data.order);
      setPhase(data.order.status);
    } catch {
      setError(t.buy.errServer);
    } finally {
      setSending(false);
    }
  }

  async function submitHash(hash: string) {
    if (!order) return;
    setPhase("confirmando");
    setSending(true);
    try {
      const response = await fetch("/api/orders.php", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(csrf ? { "X-CSRF-Token": csrf } : {}),
        },
        body: JSON.stringify({ action: "tx", order_id: order.order_id, tx_hash: hash }),
      });
      const data = (await response.json().catch(() => ({}))) as { status?: string; reason?: string; order?: OrderView };
      if (data.order) setOrder(data.order);
      if (data.status === "ativo") {
        setPhase("ativo");
        window.setTimeout(() => navigate("/cliente"), 600);
      } else if (data.status === "analise" || data.reason === "repetida") {
        setPhase("analise");
      } else {
        setPhase("confirmando");
      }
    } catch {
      setError(t.buy.errServer);
    } finally {
      setSending(false);
    }
  }

  const receive = order?.receiving_wallet || catalog.wallet;
  const receiveOk = WALLET_RE.test(receive);

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="buy-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="buy-title">{t.buy.title}</h2>
        <p>{t.buy.amount}: {money(Number(order?.price_usdc ?? price.amount), lang)}</p>
        <p>{t.buy.network}: Polygon</p>
        {receiveOk ? <p>{t.buy.address}: <strong>{receive}</strong></p> : <p className="warn">{t.buy.missingWallet}</p>}
        {phase === "ativo" ? <p className="ok">{t.buy.active}</p> : null}
        {phase === "analise" ? <p className="warn">{t.buy.review}</p> : null}
        {phase === "confirmando" ? <p>{t.buy.confirming}</p> : null}
        {phase === "expirado" ? <p className="warn">{t.buy.expired}</p> : null}
        {!order ? (
          <div className="stack">
            {PRIVY_ENABLED ? (
              <PrivyWalletPicker
                setEmbeddedAddress={setEmbeddedAddress}
                setAccessToken={setAccessToken}
                useExternal={useExternal}
                setUseExternal={setUseExternal}
                externalFrom={externalFrom}
                setExternalFrom={setExternalFrom}
                embeddedLabel={t.buy.fromEmbedded}
                externalLabel={t.buy.fromExternal}
              />
            ) : (
              <label>
                {t.buy.from}
                <input value={plainFrom} onChange={(event) => setPlainFrom(event.target.value)} autoComplete="off" placeholder="0x..." />
              </label>
            )}
            <label>
              <input type="checkbox" checked={offers} onChange={(event) => setOffers(event.target.checked)} /> {t.buy.offers}
            </label>
            <div className="hp" aria-hidden="true">
              <input name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(event) => setHp(event.target.value)} />
            </div>
            {error ? <p className="err" role="alert">{error}</p> : null}
            <button className="btn block" type="button" disabled={sending || !receiveOk} onClick={() => { void reserve(); }}>
              {sending ? t.buy.creating : t.buy.payUsdc}
            </button>
          </div>
        ) : null}
        {order && phase !== "ativo" && phase !== "analise" && PRIVY_ENABLED ? (
          <PayActions
            order={order}
            lang={lang}
            payUsdc={t.buy.payUsdc}
            payCard={t.buy.payCard}
            partner={t.buy.partner}
            waiting={t.buy.waitingBalance}
            busy={sending}
            cardArmed={cardArmed}
            onHash={(hash) => { void submitHash(hash); }}
            onArmCard={() => setCardArmed(true)}
            onError={() => setError(t.buy.errServer)}
          />
        ) : null}
        {order && !PRIVY_ENABLED && phase !== "ativo" ? <p className="warn">{t.buy.login}</p> : null}
        <button className="ghost" type="button" onClick={onClose}>{t.buy.close}</button>
      </div>
    </div>
  );
}
