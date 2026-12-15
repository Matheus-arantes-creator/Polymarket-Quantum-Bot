/**
 * Only rendered when PRIVY_ENABLED is true.
 * Privy hooks are safe here because PrivyProvider is in the tree.
 */
import { useLogin, useLogout, usePrivy, useSigners, useWallets } from "@privy-io/react-auth";
import { useEffect, useRef, useState } from "react";
import { BOTS } from "../config/bots";
import type { PlanId } from "../config/pricing";
import { emptyLedger, ledgerFromCarteira, mergeEngine, unreadLedger, type DeskLedger } from "../desk/ledger";
import { PROFILE_LIMITS, shortWallet, type DeskPreset } from "../desk/profiles";
import type { BotSettings, EngineResult } from "../engine";
import { engineGet, enginePostBots, enginePostRevoke, enginePostStop } from "../engine";
import { useI18n } from "../i18n";
import { useBuy } from "./BuyModal";
import { ClientDesk, planLabel, type DeskPlan, type DeskView } from "./ClientDesk";

interface Registration {
  id: number;
  plan_id: string;
  price_paid: number;
  from_wallet: string;
  status: "pendente" | "ativo" | "expirado" | "recusado";
  starts_at: string | null;
  expires_at: string | null;
  privy_user_id: string | null;
}

interface Me {
  email: string | null;
  csrf: string;
  embedded_wallet?: string | null;
  registrations: Registration[];
}

const KNOWN_PLANS = ["1d", "7d", "30d", "90d"] as const;

function daysLeft(iso: string | null): string | null {
  if (!iso) return null;
  const end = new Date(iso).getTime();
  if (Number.isNaN(end)) return null;
  const days = Math.ceil((end - Date.now()) / 86400000);
  if (days < 0) return "encerrado";
  return days === 1 ? "1 dia" : `${days} dias`;
}

function isKnownPlan(planId: string): planId is PlanId {
  return (KNOWN_PLANS as readonly string[]).includes(planId);
}

export function PrivyClientInner({
  view,
  onOpenRobos,
  robotId,
  onOpenRobot,
  onCloseRobot,
}: {
  view: DeskView;
  onOpenRobos: () => void;
  robotId: string | null;
  onOpenRobot: (id: string) => void;
  onCloseRobot: () => void;
}) {
  const { ready, authenticated, getAccessToken, user } = usePrivy();
  const { login } = useLogin();
  const { logout } = useLogout();
  const { wallets } = useWallets();
  const { removeSigners } = useSigners();
  const { t } = useI18n();
  const { openBuy } = useBuy();

  const [me, setMe] = useState<Me | null>(null);
  const [engine, setEngine] = useState<EngineResult | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const [ledger, setLedger] = useState<DeskLedger>(unreadLedger);
  const told = useRef(false);

  useEffect(() => {
    if (!authenticated) return;
    getAccessToken()
      .then((tok) => setAccessToken(tok))
      .catch(() => setAccessToken(null));
  }, [authenticated, getAccessToken]);

  useEffect(() => {
    if (!authenticated || !accessToken) return;
    const embeddedWallet = user?.wallet?.address ?? null;
    fetch("/api/auth/privy.php", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: accessToken, embedded_wallet: embeddedWallet }),
    })
      .then(() => fetch("/api/client/me.php", { credentials: "include" }))
      .then((r) => (r.ok ? r.json() : null))
      .then((data: (Me & { ok?: boolean }) | null) => {
        if (data?.ok) setMe(data);
      })
      .catch(() => { /* silent */ });
  }, [authenticated, accessToken, user?.wallet?.address]);

  useEffect(() => {
    if (!accessToken) return;
    let stop = false;
    let timer = 0;
    const pull = () => {
      engineGet(accessToken).then((result) => {
        if (stop) return;
        setEngine(result);
        if (!result.ok) timer = window.setTimeout(pull, 8000);
      }).catch(() => {
        if (stop) return;
        setEngine({ ok: false, disconnected: true, attemptedAt: new Date().toISOString() });
        timer = window.setTimeout(pull, 8000);
      });
    };
    pull();
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
  }, [accessToken, retry]);

  useEffect(() => {
    if (!engine || engine.ok || !me?.csrf || told.current) return;
    told.current = true;
    void fetch("/api/client/alerta.php", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": me.csrf },
      body: "{}",
    }).catch(() => { /* o selo já está na tela */ });
  }, [engine, me]);

  useEffect(() => {
    if (!me) return;
    const wallet = me.embedded_wallet ?? "";
    if (!/^0x[a-fA-F0-9]{40}$/.test(wallet)) {
      setLedger(emptyLedger());
      return;
    }
    let stop = false;
    fetch(`/api/carteira.php?carteira=${encodeURIComponent(wallet)}`, { credentials: "include" })
      .then((response) => (response.ok ? response.json() : { ok: false }))
      .then((data: unknown) => {
        if (!stop) setLedger(ledgerFromCarteira(data));
      })
      .catch(() => {
        if (!stop) setLedger(unreadLedger());
      });
    return () => {
      stop = true;
    };
  }, [me]);

  if (!ready) return <p>Lendo a entrada.</p>;

  if (!authenticated) {
    return (
      <div className="desk-empty">
        <p className="lead">{t.client.loginPrompt}</p>
        <button className="btn" type="button" onClick={login}>Entrar</button>
      </div>
    );
  }

  const activeReg = me?.registrations.find((row) => row.status === "ativo")
    ?? me?.registrations.find((row) => row.status === "pendente")
    ?? null;
  const label = planLabel(activeReg?.plan_id);
  const plan: DeskPlan | null = activeReg && label
    ? { label, status: t.client.status[activeReg.status], days: daysLeft(activeReg.expires_at) }
    : null;
  const rank = activeReg?.plan_id === "1d" ? "1d" : activeReg && label && activeReg.plan_id !== "1d" ? "full" : null;
  const quorum = import.meta.env.VITE_PRIVY_KEY_QUORUM_ID as string | undefined;
  const policy = import.meta.env.VITE_PRIVY_POLICY_ID as string | undefined;
  const policyReady = typeof quorum === "string" && quorum.length > 0 && typeof policy === "string" && policy.length > 0;

  function down() {
    if (!engine?.ok) setRetry((n) => n + 1);
  }

  async function writeBots(next: BotSettings[]) {
    if (!accessToken) {
      down();
      return;
    }
    setSaving(true);
    setNotice("");
    const result = await enginePostBots(accessToken, next);
    setEngine(result);
    setSaving(false);
    if (!result.ok) setRetry((n) => n + 1);
  }

  function onToggleAll() {
    if (!engine?.ok || !accessToken || engine.data.illustrative || engine.data.mode !== "real") {
      down();
      return;
    }
    if (engine.data.bots.some((bot) => bot.enabled)) {
      setSaving(true);
      enginePostStop(accessToken).then((result) => {
        setEngine(result);
        setSaving(false);
        if (!result.ok) setRetry((n) => n + 1);
      }).catch(() => {
        setSaving(false);
        setRetry((n) => n + 1);
      });
      return;
    }
    if (!rank) {
      setNotice("Escolha um plano para ligar os robôs.");
      return;
    }
    const next = engine.data.bots.map((bot) => {
      const card = BOTS.find((item) => item.id === bot.id);
      const unlocked = card ? card.minPlan === "1d" || rank === "full" : false;
      return unlocked ? { ...bot, enabled: true } : bot;
    });
    if (!next.some((bot) => bot.enabled)) {
      setNotice("O motor não devolveu um robô deste plano.");
      return;
    }
    void writeBots(next);
  }

  function onToggleBot(id: string, enabled: boolean) {
    if (!engine?.ok || !accessToken || engine.data.illustrative || engine.data.mode !== "real") {
      down();
      return;
    }
    const card = BOTS.find((item) => item.id === id);
    const unlocked = card ? rank === "full" || (rank === "1d" && card.minPlan === "1d") : false;
    if (!unlocked) {
      setNotice("Este robô pede um plano que cobre ele.");
      return;
    }
    const current = engine.data.bots.find((bot) => bot.id === id);
    if (!current) {
      setNotice("O motor não devolveu o ajuste deste robô.");
      return;
    }
    const next = engine.data.bots.map((bot) => (bot.id === id ? { ...bot, enabled } : bot));
    void writeBots(next);
  }

  function onPreset(preset: DeskPreset) {
    if (!engine?.ok || !accessToken || engine.data.illustrative || engine.data.mode !== "real") {
      down();
      return;
    }
    const limits = PROFILE_LIMITS[preset];
    void writeBots(engine.data.bots.map((bot) => ({ ...bot, preset, ...limits })));
  }

  function onSaveLimits(limits: { stop_daily: number; max_order: number; max_position: number }) {
    const values = [limits.stop_daily, limits.max_order, limits.max_position];
    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      setNotice("Informe os três limites com número válido. Nada foi gravado.");
      return;
    }
    if (!engine?.ok || !accessToken || engine.data.illustrative || engine.data.mode !== "real") {
      down();
      return;
    }
    void writeBots(engine.data.bots.map((bot) => ({ ...bot, ...limits })));
  }

  async function onRevoke() {
    const embedded = wallets.find((wallet) => wallet.walletClientType === "privy");
    if (!embedded) return;
    setSaving(true);
    setNotice("");
    try {
      await removeSigners({ address: embedded.address });
    } catch {
      setSaving(false);
      setNotice("A revogação falhou. Tente novamente.");
      return;
    }
    if (me?.csrf) {
      await fetch("/api/client/revoke.php", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": me.csrf },
        body: "{}",
      }).catch(() => { /* a Privy já revogou */ });
    }
    if (accessToken) {
      const result = await enginePostRevoke(accessToken);
      setEngine(result);
      if (!result.ok) setRetry((n) => n + 1);
    }
    setNotice("Autorização revogada.");
    setSaving(false);
  }

  const shownLedger = mergeEngine(ledger, engine);

  return (
    <ClientDesk
      view={view}
      plan={me == null ? null : plan}
      rank={me == null ? null : rank}
      engine={engine}
      policyReady={policyReady}
      accountReady={me != null}
      notice={notice}
      reconnecting={engine != null && !engine.ok}
      walletShort={shortWallet(me?.embedded_wallet)}
      saving={saving}
      onLogout={() => {
        void logout();
        setMe(null);
        setEngine(null);
        setAccessToken(null);
      }}
      onOpenRobos={onOpenRobos}
      onToggleAll={onToggleAll}
      onToggleBot={onToggleBot}
      onPreset={onPreset}
      onSaveLimits={onSaveLimits}
      onRevoke={() => { void onRevoke(); }}
      onRenew={activeReg && isKnownPlan(activeReg.plan_id)
        ? () => openBuy(activeReg.plan_id as PlanId, typeof activeReg.from_wallet === "string" ? activeReg.from_wallet : "")
        : null}
      auth={<AuthPanel accessToken={accessToken} engine={engine} onEngineUpdate={setEngine} />}
      ledger={shownLedger}
      robotId={robotId}
      onOpenRobot={onOpenRobot}
      onCloseRobot={onCloseRobot}
    />
  );
}

function AuthPanel({
  accessToken,
  engine,
  onEngineUpdate,
}: {
  accessToken: string | null;
  engine: EngineResult | null;
  onEngineUpdate: (r: EngineResult) => void;
}) {
  const { wallets } = useWallets();
  const { addSigners } = useSigners();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [authErr, setAuthErr] = useState("");

  const QUORUM_ID = import.meta.env.VITE_PRIVY_KEY_QUORUM_ID as string | undefined;
  const POLICY_ID = import.meta.env.VITE_PRIVY_POLICY_ID as string | undefined;
  const policyReady =
    typeof QUORUM_ID === "string" &&
    QUORUM_ID.length > 0 &&
    typeof POLICY_ID === "string" &&
    POLICY_ID.length > 0;

  const embedded = wallets.find((w) => w.walletClientType === "privy");
  const signerAuthorized = engine?.ok && engine.data.mode === "real" && !engine.data.illustrative
    ? engine.data.signer_authorized
    : false;

  if (!policyReady) return null;

  async function authorize() {
    if (!embedded) return;
    setBusy(true);
    setAuthErr("");
    try {
      await addSigners({
        address: embedded.address,
        signers: [{ signerId: QUORUM_ID as string, policyIds: [POLICY_ID as string] }],
      });
      if (accessToken) {
        const result = await engineGet(accessToken);
        onEngineUpdate(result);
        const me = await fetch("/api/client/me.php", { credentials: "include" });
        const bag = (await me.json().catch(() => ({}))) as { csrf?: string };
        if (bag.csrf) {
          await fetch("/api/client/authorized.php", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json", "X-CSRF-Token": bag.csrf },
            body: "{}",
          });
        }
      }
    } catch {
      setAuthErr(t.client.authFail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p>{t.client.authDesc}</p>
      {signerAuthorized ? <p>Autorização ativa.</p> : (
        <button className="btn" type="button" disabled={busy || !embedded} onClick={() => { void authorize(); }}>
          {t.client.authBtn}
        </button>
      )}
      {authErr ? <p className="err">{authErr}</p> : null}
    </div>
  );
}
