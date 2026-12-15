import { usePrivy } from "@privy-io/react-auth";
import { useEffect } from "react";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useHomeLang } from "../vitrine/lang";

export function HowPage() {
  const { c } = useHomeLang();
  return (
    <section className="wrap section">
      <h1>{c.howPage.title}</h1>
      <div className="steps">
        {c.howPage.steps.map((step) => (
          <article key={step.t}><h2>{step.t}</h2><p>{step.d}</p></article>
        ))}
      </div>
      <h2>{c.howPage.allowTitle}</h2>
      <ul>
        {c.howPage.allow.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </section>
  );
}

function EnterInner() {
  const { login, authenticated, ready } = usePrivy();
  const { c } = useHomeLang();
  useEffect(() => {
    if (ready && authenticated) navigate("/cliente");
  }, [authenticated, ready]);
  return (
    <section className="wrap section login-screen">
      <div className="login-card chart-card">
        <h1>{c.enter.title}</h1>
        <button className="btn block" type="button" onClick={login}>{c.enter.button}</button>
        <p className="muted">{c.enter.note}</p>
      </div>
    </section>
  );
}

export function EnterPage() {
  const { c } = useHomeLang();
  if (!PRIVY_ENABLED) {
    return (
      <section className="wrap section">
        <h1>{c.enter.title}</h1>
        <p>{c.enter.unavailable}</p>
      </section>
    );
  }
  return <EnterInner />;
}

export function LegalPage({ kind }: { kind: "termos" | "privacidade" | "risco" }) {
  const { c } = useHomeLang();
  if (kind === "risco") {
    return (
      <section className="wrap section legal">
        <h1>{c.legal.riskTitle}</h1>
        <p>{c.risk}</p>
        <p>{c.legal.riskExtra}</p>
      </section>
    );
  }
  if (kind === "privacidade") {
    return (
      <section className="wrap section legal">
        <h1>{c.legal.privacyTitle}</h1>
        <p>{c.legal.privacy1}</p>
        <p>{c.legal.privacy2}</p>
      </section>
    );
  }
  return (
    <section className="wrap section legal">
      <h1>{c.legal.termsTitle}</h1>
      <p>{c.legal.terms1}</p>
      <p>{c.legal.terms2}</p>
      <p className="risk">{c.risk}</p>
    </section>
  );
}

export function NotFound() {
  const { c } = useHomeLang();
  return (
    <section className="wrap section">
      <h1>{c.notFound.title}</h1>
      <p>{c.notFound.body}</p>
      <button className="btn" type="button" onClick={() => navigate("/")}>{c.notFound.home}</button>
    </section>
  );
}
