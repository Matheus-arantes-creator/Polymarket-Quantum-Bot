import { usePrivy, useSigners, useWallets } from "@privy-io/react-auth";
import { useEffect, useState } from "react";
import { BOTS } from "../config/bots";
import type { BotSettings, EngineResult } from "../engine";
import { engineGet, enginePostBots } from "../engine";
import { navigate } from "../router";

const CAREFUL = ["convergence", "risk_exit"];
const BALANCED = ["convergence", "risk_exit", "crypto_short", "oscillation", "market_making"];

export function Activation({ onDone }: { onDone: () => void }) {
  const { getAccessToken, user } = usePrivy();
  const { wallets } = useWallets();
  const { addSigners } = useSigners();
  const [token, setToken] = useState<string | null>(null);
  const [engine, setEngine] = useState<EngineResult | null>(null);
  const [picked, setPicked] = useState<string[]>(BALANCED);
  const [preset, setPreset] = useState<"conservador" | "moderado" | "arrojado">("moderado");
  const [stopDaily, setStopDaily] = useState(25);
  const [maxOrder, setMaxOrder] = useState(15);
  const [maxPosition, setMaxPosition] = useState(40);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const quorum = import.meta.env.VITE_PRIVY_KEY_QUORUM_ID as string | undefined;
  const policy = import.meta.env.VITE_PRIVY_POLICY_ID as string | undefined;
  const policyReady = typeof quorum === "string" && quorum.length > 0 && typeof policy === "string" && policy.length > 0;
  const embedded = wallets.find((wallet) => wallet.walletClientType === "privy");

  useEffect(() => {
    getAccessToken().then(setToken).catch(() => setToken(null));
  }, [getAccessToken]);

  useEffect(() => {
    if (!token) return;
    const wallet = user?.wallet?.address ?? null;
    void fetch("/api/auth/privy.php", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ access_token: token, embedded_wallet: wallet }),
    })
      .then(() => engineGet(token))
      .then(setEngine)
      .catch(() => setEngine({ ok: false, disconnected: true, attemptedAt: new Date().toISOString() }));
  }, [token, user?.wallet?.address]);

  function applyProfile(kind: "cuidadoso" | "equilibrado" | "arrojado") {
    if (kind === "cuidadoso") {
      setPreset("conservador");
      setPicked(CAREFUL);
      setStopDaily(10);
      setMaxOrder(5);
      setMaxPosition(15);
    } else if (kind === "equilibrado") {
      setPreset("moderado");
      setPicked(BALANCED);
      setStopDaily(25);
      setMaxOrder(15);
      setMaxPosition(40);
    } else {
      setPreset("arrojado");
      setPicked(BOTS.map((bot) => bot.id));
      setStopDaily(50);
      setMaxOrder(25);
      setMaxPosition(80);
    }
  }

  async function authorize() {
    if (!embedded || !policyReady || !quorum || !policy) return;
    setBusy(true);
    setMsg("");
    try {
      await addSigners({
        address: embedded.address,
        signers: [{ signerId: quorum, policyIds: [policy] }],
      });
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
      if (token) setEngine(await engineGet(token));
      setMsg("Autorização enviada.");
    } catch {
      setMsg("A autorização falhou. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  async function turnOn() {
    if (!token || !engine?.ok || engine.data.bots.length === 0) {
      setMsg("Reconectando...");
      return;
    }
    setBusy(true);
    const next: BotSettings[] = engine.data.bots.map((bot) => ({
      ...bot,
      enabled: picked.includes(bot.id),
      preset,
      stop_daily: stopDaily,
      max_order: maxOrder,
      max_position: maxPosition,
    }));
    const result = await enginePostBots(token, next);
    setEngine(result);
    setBusy(false);
    if (!result.ok) {
      setMsg("Reconectando...");
      return;
    }
    setMsg("Pedido enviado ao motor.");
    onDone();
  }

  return (
    <div className="stack">
      <h3>Ativar</h3>
      {policyReady ? (
        <button className="btn" type="button" disabled={busy || !embedded} onClick={() => { void authorize(); }}>
          Autorizar o Tradyn na minha carteira
        </button>
      ) : null}
      <p>Escolha um perfil ou marque um robô por vez.</p>
      <div className="tabs">
        <button className="ghost" type="button" onClick={() => applyProfile("cuidadoso")}>Cuidadoso</button>
        <button className="ghost" type="button" onClick={() => applyProfile("equilibrado")}>Equilibrado</button>
        <button className="ghost" type="button" onClick={() => applyProfile("arrojado")}>Arrojado</button>
      </div>
      {BOTS.map((bot) => (
        <label key={bot.id}>
          <span>
            <input
              type="checkbox"
              checked={picked.includes(bot.id)}
              onChange={(event) => {
                setPicked((prev) => event.target.checked ? [...prev, bot.id] : prev.filter((id) => id !== bot.id));
              }}
            />
            {" "}{bot.name.pt}
          </span>
        </label>
      ))}
      <label>Limite de perda no dia (US$)
        <input type="number" min={0} value={stopDaily} onChange={(event) => setStopDaily(Number(event.target.value))} />
      </label>
      <label>Maior ordem (US$)
        <input type="number" min={0} value={maxOrder} onChange={(event) => setMaxOrder(Number(event.target.value))} />
      </label>
      <label>Maior posição (US$)
        <input type="number" min={0} value={maxPosition} onChange={(event) => setMaxPosition(Number(event.target.value))} />
      </label>
      {msg ? <p>{msg}</p> : null}
      <button className="btn" type="button" disabled={busy} onClick={() => { void turnOn(); }}>Ligar robôs</button>
      <button className="ghost" type="button" onClick={() => navigate("/cliente")}>Ir ao painel</button>
    </div>
  );
}
