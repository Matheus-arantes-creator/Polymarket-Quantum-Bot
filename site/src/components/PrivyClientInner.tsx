/**
 * Only rendered when PRIVY_ENABLED is true.
 * Privy hooks are safe here because PrivyProvider is in the tree.
 */
import { useLogin, useLogout, usePrivy, useSigners, useWallets } from "@privy-io/react-auth";
import { useEffect, useState } from "react";
import { BOTS } from "../config/bots";
import type { PlanId } from "../config/pricing";
import type { BotSettings, EnginePayload, EngineResult } from "../engine";
import { engineGet, enginePostBots, enginePostMode, enginePostStop } from "../engine";
import { money } from "../format";
import { useI18n } from "../i18n";
import { useBuy } from "./BuyModal";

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
  registrations: Registration[];
}

export function PrivyClientInner() {
  const { ready, authenticated, getAccessToken, user } = usePrivy();
  const { login } = useLogin();
  const { logout } = useLogout();
  const { t, lang } = useI18n();
  const { openBuy } = useBuy();

  const [me, setMe] = useState<Me | null>(null);
  const [engine, setEngine] = useState<EngineResult | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);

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
    engineGet(accessToken).then(setEngine).catch(() => {
      setEngine({ ok: false, disconnected: true, attemptedAt: new Date().toISOString() });
    });
  }, [accessToken]);

  if (!ready) return <p>...</p>;

  if (!authenticated) {
    return (
      <div>
        <p className="lead">{t.client.loginPrompt}</p>
        <button className="btn" type="button" onClick={login}>
          {t.nav.subscribe}
        </button>
      </div>
    );
  }

  const activeReg = me?.registrations.find(
    (r) => r.status === "ativo" || r.status === "pendente"
  ) ?? null;

  return (
    <div className="stack">
      <button
        className="ghost"
        type="button"
        onClick={() => {
          void logout();
          setMe(null);
          setEngine(null);
          setAccessToken(null);
        }}
      >
        {t.client.logout}
      </button>

      {/* 1. Overview */}
      <section className="client-section">
        {me && me.registrations.length === 0 ? <p>{t.client.empty}</p> : null}
        {me?.registrations.map((row) => (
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
            <button
              className="btn"
              type="button"
              onClick={() => openBuy(row.plan_id as PlanId, row.from_wallet)}
            >
              {t.client.renew}
            </button>
          </article>
        ))}
      </section>

      {/* 2. Authorization */}
      <section className="client-section">
        <h2>{t.client.authTitle}</h2>
        <AuthPanel accessToken={accessToken} engine={engine} onEngineUpdate={setEngine} />
      </section>

      {/* 3. Robots */}
      <section className="client-section">
        <h2>{t.client.robotsTitle}</h2>
        <RobotsPanel
          activeReg={activeReg}
          engine={engine}
          accessToken={accessToken}
          onEngineUpdate={setEngine}
        />
      </section>

      {/* 4. Mode */}
      {engine?.ok ? (
        <section className="client-section">
          <h2>{t.client.modeTitle}</h2>
          <ModePanel
            engine={engine.data}
            accessToken={accessToken}
            onEngineUpdate={setEngine}
          />
        </section>
      ) : null}

      {/* 5. Positions + Orders */}
      {engine?.ok ? (
        <section className="client-section">
          <h2>{t.client.positionsTitle}</h2>
          {engine.data.positions.length === 0 ? (
            <p>-</p>
          ) : (
            <ul>
              {engine.data.positions.map((pos) => (
                <li key={pos.id}>
                  {pos.market} {pos.side} {pos.size} @ {pos.entry}
                </li>
              ))}
            </ul>
          )}
          <h2>{t.client.ordersTitle}</h2>
          {engine.data.orders.length === 0 ? (
            <p>-</p>
          ) : (
            <ul>
              {engine.data.orders.map((ord) => (
                <li key={ord.id}>
                  {ord.market} {ord.side} {ord.size} @ {ord.price} ({ord.status})
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* 6. Paper P&L */}
      {engine?.ok ? (
        <section className="client-section">
          <h2>{t.client.pnlTitle}</h2>
          {engine.data.illustrative ? (
            <p className="illustrative-banner">{t.client.pnlIllustrative}</p>
          ) : null}
          <p>
            {t.client.pnlSince}: {engine.data.pnl.since.slice(0, 10)}
          </p>
          <p>
            {t.client.pnlRealized}: {money(engine.data.pnl.realized, lang)}
          </p>
          <p>
            {t.client.pnlOpen}: {money(engine.data.pnl.open, lang)}
          </p>
          <p className="warn">{t.client.pnlWarning}</p>
          <ul>
            {engine.data.pnl.by_bot.map((b) => (
              <li key={b.id}>
                {b.id}: {t.client.pnlRealized} {money(b.realized, lang)} /{" "}
                {t.client.pnlOpen} {money(b.open, lang)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* 7. Activity + Stop all */}
      {engine?.ok ? (
        <section className="client-section">
          <h2>{t.client.activityTitle}</h2>
          {engine.data.activity.map((entry, i) => (
            <p key={i} className="meta-line">
              {entry.at.slice(0, 19)} {entry.text}
            </p>
          ))}
          <button
            className="btn danger"
            type="button"
            onClick={() => {
              if (accessToken) {
                enginePostStop(accessToken).then(setEngine).catch(() => { /* ignore */ });
              }
            }}
          >
            {t.client.stopAll}
          </button>
        </section>
      ) : null}

      {/* Disconnected */}
      {engine && !engine.ok ? (
        <section className="client-section">
          <p className="warn">{t.client.disconnected}</p>
          <p className="meta-line">{engine.attemptedAt}</p>
        </section>
      ) : null}
    </div>
  );
}

// ---- Authorization panel ----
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
  const { addSigners, removeSigners } = useSigners();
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
  const signerAuthorized = engine?.ok ? engine.data.signer_authorized : false;

  if (!policyReady) {
    return (
      <div>
        <p className="meta-line">
          <strong>{t.client.authNoPolicyTitle}</strong>
        </p>
        <p className="meta-line">{t.client.authNoPolicyDesc}</p>
      </div>
    );
  }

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

  async function revoke() {
    if (!embedded) return;
    setBusy(true);
    setAuthErr("");
    try {
      await removeSigners({ address: embedded.address });
      if (accessToken) {
        const result = await engineGet(accessToken);
        onEngineUpdate(result);
      }
    } catch {
      setAuthErr(t.client.authRevokeFail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <p>{t.client.authDesc}</p>
      {!signerAuthorized ? (
        <button
          className="btn"
          type="button"
          disabled={busy || !embedded}
          onClick={() => { void authorize(); }}
        >
          {t.client.authBtn}
        </button>
      ) : (
        <button
          className="ghost"
          type="button"
          disabled={busy}
          onClick={() => { void revoke(); }}
        >
          {t.client.authRevokeBtn}
        </button>
      )}
      {authErr ? <p className="err">{authErr}</p> : null}
    </div>
  );
}

// ---- Robots panel ----
function RobotsPanel({
  activeReg,
  engine,
  accessToken,
  onEngineUpdate,
}: {
  activeReg: Registration | null;
  engine: EngineResult | null;
  accessToken: string | null;
  onEngineUpdate: (r: EngineResult) => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  const [localBots, setLocalBots] = useState<BotSettings[] | null>(null);

  const engineBots = engine?.ok ? engine.data.bots : null;

  useEffect(() => {
    if (engineBots) setLocalBots(engineBots);
  }, [engineBots]);

  const planUnlocked: "1d" | "full" | null = activeReg
    ? activeReg.plan_id === "1d"
      ? "1d"
      : "full"
    : null;

  function botUnlocked(botMinPlan: "1d" | "full"): boolean {
    if (!planUnlocked) return false;
    if (botMinPlan === "1d") return true;
    return planUnlocked === "full";
  }

  async function saveBot(updated: BotSettings) {
    if (!localBots || !accessToken) return;
    setSaving(true);
    const next = localBots.map((b) => (b.id === updated.id ? updated : b));
    setLocalBots(next);
    const result = await enginePostBots(accessToken, next);
    onEngineUpdate(result);
    setSaving(false);
  }

  return (
    <div className="bots-panel">
      {BOTS.map((bot) => {
        const unlocked = botUnlocked(bot.minPlan);
        const settings = localBots?.find((b) => b.id === bot.id);
        if (!unlocked || !settings) {
          return (
            <div className="bot-panel-row locked" key={bot.id}>
              <span>{bot.name["pt"]}</span>
              <span className="meta-line badge">
                {bot.minPlan === "1d"
                  ? t.client.robotsLockedBy.replace("{plan}", "1d")
                  : t.client.robotsLockedBy.replace("{plan}", "7d/30d/90d")}
              </span>
            </div>
          );
        }
        return (
          <article className="bot-panel-row" key={bot.id}>
            <div className="bot-panel-top">
              <strong>{bot.name["pt"]}</strong>
              <label className="toggle-label">
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  disabled={saving}
                  onChange={(e) => { void saveBot({ ...settings, enabled: e.target.checked }); }}
                />
                {settings.enabled ? "On" : "Off"}
              </label>
            </div>
            <label>
              {t.client.preset}
              <select
                value={settings.preset}
                disabled={saving}
                onChange={(e) => {
                  void saveBot({ ...settings, preset: e.target.value as BotSettings["preset"] });
                }}
              >
                <option value="conservador">{t.client.presetConservador}</option>
                <option value="moderado">{t.client.presetModerado}</option>
              </select>
            </label>
            <label>
              {t.client.stopDaily}
              <input
                type="number"
                value={settings.stop_daily}
                disabled={saving}
                min={0}
                onChange={(e) => {
                  void saveBot({ ...settings, stop_daily: Number(e.target.value) });
                }}
              />
            </label>
            <label>
              {t.client.maxOrder}
              <input
                type="number"
                value={settings.max_order}
                disabled={saving}
                min={0}
                onChange={(e) => {
                  void saveBot({ ...settings, max_order: Number(e.target.value) });
                }}
              />
            </label>
            <label>
              {t.client.maxPosition}
              <input
                type="number"
                value={settings.max_position}
                disabled={saving}
                min={0}
                onChange={(e) => {
                  void saveBot({ ...settings, max_position: Number(e.target.value) });
                }}
              />
            </label>
          </article>
        );
      })}
      {saving ? <p className="meta-line">{t.client.saving}</p> : null}
    </div>
  );
}

// ---- Mode panel ----
function ModePanel({
  engine,
  accessToken,
  onEngineUpdate,
}: {
  engine: EnginePayload;
  accessToken: string | null;
  onEngineUpdate: (r: EngineResult) => void;
}) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);

  async function switchMode(next: "paper" | "real") {
    if (!accessToken) return;
    setBusy(true);
    const result = await enginePostMode(accessToken, next);
    onEngineUpdate(result);
    setBusy(false);
  }

  return (
    <div>
      <p>
        {t.client.modePaper} {engine.mode === "paper" ? "✓" : ""}
      </p>
      <p>
        {t.client.modeReal} {engine.mode === "real" ? "✓" : ""}
      </p>
      {engine.mode === "paper" ? (
        engine.real_available ? (
          <button
            className="btn"
            type="button"
            disabled={busy}
            onClick={() => { void switchMode("real"); }}
          >
            {t.client.modeReal}
          </button>
        ) : (
          <p className="meta-line">
            {t.client.modeRealUnavailable}: {engine.real_reason}
          </p>
        )
      ) : (
        <button
          className="ghost"
          type="button"
          disabled={busy}
          onClick={() => { void switchMode("paper"); }}
        >
          {t.client.modePaper}
        </button>
      )}
    </div>
  );
}
