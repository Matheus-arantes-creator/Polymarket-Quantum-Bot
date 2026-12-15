import { useEffect, useState } from "react";
import { BOTS } from "../config/bots";
import { emptyLedger } from "../desk/ledger";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { Logo } from "./Nav";
import { ClientDesk, type DeskView } from "./ClientDesk";
import { PrivyClientInner } from "./PrivyClientInner";

const VIEWS: { id: DeskView; label: string }[] = [
  { id: "visao", label: "Painel" },
  { id: "robos", label: "Robôs" },
  { id: "operacoes", label: "Operações" },
  { id: "mercados", label: "Mercados" },
  { id: "config", label: "Configurações" },
];

const ALIAS: Record<string, DeskView> = {
  ordens: "operacoes",
  autorizacao: "config",
  plano: "visao",
  suporte: "config",
};

function readView(): DeskView {
  const aba = new URLSearchParams(window.location.search).get("aba");
  if (!aba) return "visao";
  if (VIEWS.some((item) => item.id === aba)) return aba as DeskView;
  return ALIAS[aba] ?? "visao";
}

function readRobot(): string | null {
  const id = new URLSearchParams(window.location.search).get("robo");
  return id && BOTS.some((bot) => bot.id === id) ? id : null;
}

function isPreview(): boolean {
  return import.meta.env.DEV && new URLSearchParams(window.location.search).get("ver") === "painel";
}

export function ClientPage() {
  const [view, setView] = useState<DeskView>(readView);
  const [robot, setRobot] = useState<string | null>(readRobot);
  const [ledger] = useState(() => emptyLedger());
  const current = VIEWS.find((item) => item.id === view) ?? VIEWS[0];
  const preview = isPreview();

  useEffect(() => {
    document.title = `${current.label} · Tradyn`;
    const onPop = () => {
      setView(readView());
      setRobot(readRobot());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [current.label]);

  function go(id: DeskView) {
    const params = new URLSearchParams(window.location.search);
    params.delete("robo");
    if (id === "visao") params.delete("aba");
    else params.set("aba", id);
    const query = params.toString();
    navigate(query ? `/cliente?${query}` : "/cliente");
    setView(id);
    setRobot(null);
  }

  function openRobot(id: string) {
    const params = new URLSearchParams(window.location.search);
    params.set("aba", "robos");
    params.set("robo", id);
    navigate(`/cliente?${params.toString()}`);
    setView("robos");
    setRobot(id);
  }

  function closeRobot() {
    const params = new URLSearchParams(window.location.search);
    params.delete("robo");
    params.set("aba", "robos");
    navigate(`/cliente?${params.toString()}`);
    setView("robos");
    setRobot(null);
  }

  return (
    <div className="app">
      <aside className="app-side">
        <Logo />
        {VIEWS.map((item) => (
          <button key={item.id} className={item.id === view ? "btn" : "ghost"} type="button" onClick={() => go(item.id)}>
            {item.label}
          </button>
        ))}
      </aside>
      <main className="app-main" id="main">
        <h1>{current.label}</h1>
        {preview ? (
          <ClientDesk
            view={view}
            plan={null}
            rank={null}
            engine={{ ok: false, disconnected: true, attemptedAt: new Date(0).toISOString() }}
            policyReady={false}
            notice=""
            reconnecting
            walletShort={null}
            saving={false}
            onLogout={null}
            onOpenRobos={() => go("robos")}
            onToggleAll={() => {}}
            onToggleBot={() => {}}
            onPreset={() => {}}
            onSaveLimits={() => {}}
            onRevoke={() => {}}
            onRenew={null}
            auth={null}
            ledger={ledger}
            robotId={view === "robos" ? robot : null}
            onOpenRobot={openRobot}
            onCloseRobot={closeRobot}
          />
        ) : PRIVY_ENABLED ? (
          <PrivyClientInner
            view={view}
            onOpenRobos={() => go("robos")}
            robotId={view === "robos" ? robot : null}
            onOpenRobot={openRobot}
            onCloseRobot={closeRobot}
          />
        ) : (
          <div>
            <p>A entrada da conta ainda não está disponível. Fale com o suporte.</p>
            <button className="ghost" type="button" onClick={() => navigate("/")}>Voltar</button>
          </div>
        )}
      </main>
      <nav className="app-bottom" aria-label="painel">
        {VIEWS.map((item) => (
          <button key={item.id} className={item.id === view ? "btn" : "ghost"} type="button" onClick={() => go(item.id)}>
            {item.label}
          </button>
        ))}
      </nav>
    </div>
  );
}
