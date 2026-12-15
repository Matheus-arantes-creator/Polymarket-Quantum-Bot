import { usePrivy } from "@privy-io/react-auth";
import QRCode from "qrcode";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { shown, useCatalog } from "../catalog";
import type { PlanId } from "../config/pricing";
import { useI18n } from "../i18n";
import { usd } from "../live/feed";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { Activation } from "./Activation";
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
  const [payTab, setPayTab] = useState<"carteira" | "cartao" | "outra">("carteira");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const [txHash, setTxHash] = useState("");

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
          } else if (data.status === "analise") {
            setPhase("analise");
          } else if (data.status === "confirmando") {
            setPhase("confirmando");
          }
        })
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [order]);

  const receive = order?.receiving_wallet || catalog.wallet;
  const receiveOk = WALLET_RE.test(receive);

  useEffect(() => {
    if (!receiveOk) {
      setQr("");
      return;
    }
    let stop = false;
    QRCode.toDataURL(receive, { margin: 1, width: 180 })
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
        const known: Record<string, string> = {
          login: "Entre na conta para continuar.",
          invalido: "Os dados não foram aceitos.",
          ausente: "Faltou um dado do pedido.",
          rate: "Muitas tentativas. Espere um pouco.",
          plano: "Esse plano não está disponível.",
        };
        setError(known[data.error ?? ""] ?? t.buy.errServer);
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

  const amount = usd(Number(order?.price_usdc ?? price.amount));
  const step = phase === "ativo" ? 2 : order ? 1 : 0;

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="buy-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="buy-title">{plan.days === 1 ? "1 dia" : `${plan.days} dias`} · {amount}</h2>
        <div className="progress" aria-label="etapas">
          <span className={step === 0 ? "on" : ""}>Conta</span>
          <span className={step === 1 ? "on" : ""}>Pagar</span>
          <span className={step === 2 ? "on" : ""}>Ativar</span>
        </div>
        {phase === "analise" ? <p className="warn">{t.buy.review}</p> : null}
        {phase === "confirmando" ? <p>Aguardando confirmação</p> : null}
        {phase === "expirado" ? <p className="warn">{t.buy.expired}</p> : null}
        {!order ? (
          PRIVY_ENABLED ? (
            <ContaStep>
              <div className="stack">
                <PrivyWalletPicker
                  setEmbeddedAddress={setEmbeddedAddress}
                  setAccessToken={setAccessToken}
                  useExternal={useExternal}
                  setUseExternal={setUseExternal}
                  externalFrom={externalFrom}
                  setExternalFrom={setExternalFrom}
                  embeddedLabel="Carteira do Tradyn"
                  externalLabel="Outra carteira"
                />
                <label>
                  <input type="checkbox" checked={offers} onChange={(event) => setOffers(event.target.checked)} /> {t.buy.offers}
                </label>
                <div className="hp" aria-hidden="true">
                  <input name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(event) => setHp(event.target.value)} />
                </div>
                {error ? <p className="err" role="alert">{error}</p> : null}
                <button className="btn block" type="button" disabled={sending || !receiveOk} onClick={() => { void reserve(); }}>
                  {sending ? "Criando pedido" : "Continuar para o pagamento"}
                </button>
              </div>
            </ContaStep>
          ) : (
            <div className="stack">
              <p>A entrada da conta ainda não está disponível. Fale com o suporte.</p>
              <label>
                {t.buy.from}
                <input value={plainFrom} onChange={(event) => setPlainFrom(event.target.value)} autoComplete="off" placeholder="0x..." />
              </label>
              <div className="hp" aria-hidden="true">
                <input name="website" tabIndex={-1} autoComplete="off" value={hp} onChange={(event) => setHp(event.target.value)} />
              </div>
              {error ? <p className="err" role="alert">{error}</p> : null}
            </div>
          )
        ) : null}
        {order && phase !== "ativo" ? (
          <div className="stack">
            <p>Valor exato: <strong>{amount}</strong></p>
            <p>Rede: Polygon. Moeda: USDC.</p>
            <p className="warn">Envie só USDC na rede Polygon. Outra rede ou outro token não confirma.</p>
            {!receiveOk ? <p className="warn">{t.buy.missingWallet}</p> : null}
            <div className="tabs">
              <button className={payTab === "carteira" ? "btn" : "ghost"} type="button" onClick={() => setPayTab("carteira")}>Saldo da carteira</button>
              <button className={payTab === "cartao" ? "btn" : "ghost"} type="button" onClick={() => setPayTab("cartao")}>Cartão</button>
              <button className={payTab === "outra" ? "btn" : "ghost"} type="button" onClick={() => setPayTab("outra")}>Outra carteira</button>
            </div>
            {payTab === "carteira" && PRIVY_ENABLED ? (
              <PayActions
                order={order}
                lang={lang}
                payUsdc={`Pagar ${amount}`}
                payCard={t.buy.payCard}
                partner={t.buy.partner}
                waiting={t.buy.waitingBalance}
                busy={sending}
                cardArmed={false}
                showCard={false}
                onHash={(hash) => { void submitHash(hash); }}
                onArmCard={() => setCardArmed(true)}
                onError={() => setError(t.buy.errServer)}
              />
            ) : null}
            {payTab === "cartao" && PRIVY_ENABLED ? (
              <PayActions
                order={order}
                lang={lang}
                payUsdc={t.buy.payUsdc}
                payCard="Pagar com cartão"
                partner="O cartão abre o fluxo já ligado na conta. Se a janela não abrir, use outra carteira."
                waiting={t.buy.waitingBalance}
                busy={sending}
                cardArmed={cardArmed}
                showUsdc={false}
                onHash={(hash) => { void submitHash(hash); }}
                onArmCard={() => setCardArmed(true)}
                onError={() => setError(t.buy.errServer)}
              />
            ) : null}
            {payTab === "outra" && receiveOk ? (
              <div className="stack">
                {qr ? <img className="qr" src={qr} alt="QR do endereço de pagamento" width={180} height={180} /> : null}
                <div className="copyrow">
                  <code>{receive}</code>
                  <button className="ghost" type="button" onClick={() => {
                    void navigator.clipboard.writeText(receive).then(() => setCopied(true)).catch(() => setCopied(false));
                  }}>Copiar</button>
                </div>
                {copied ? <p className="ok">Endereço copiado.</p> : null}
                <p>Envie exatamente {amount}.</p>
              </div>
            ) : null}
            {error ? <p className="err" role="alert">{error}</p> : null}
            <details>
              <summary>Já paguei e não confirmou</summary>
              <label>Hash da transação
                <input value={txHash} onChange={(event) => setTxHash(event.target.value)} placeholder="0x..." autoComplete="off" />
              </label>
              <button className="ghost" type="button" disabled={sending || txHash.length < 10} onClick={() => { void submitHash(txHash); }}>
                Enviar hash
              </button>
            </details>
          </div>
        ) : null}
        {phase === "ativo" && PRIVY_ENABLED ? (
          <Activation onDone={() => { onClose(); navigate("/cliente"); }} />
        ) : null}
        {phase === "ativo" && !PRIVY_ENABLED ? <p className="ok">Pagamento confirmado. Entre no painel para continuar.</p> : null}
        <button className="ghost" type="button" onClick={onClose}>Fechar</button>
      </div>
    </div>
  );
}

function ContaStep({ children }: { children: ReactNode }) {
  const { ready, authenticated, login } = usePrivy();
  if (!ready) return <p>Carregando a conta...</p>;
  if (!authenticated) {
    return (
      <div className="stack">
        <p>Entre para continuar neste plano. A tela volta para o pagamento.</p>
        <button className="btn" type="button" onClick={login}>Entrar</button>
      </div>
    );
  }
  return <>{children}</>;
}
