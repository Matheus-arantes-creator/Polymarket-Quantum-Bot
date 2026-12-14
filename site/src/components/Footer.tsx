import { useState, type FormEvent } from "react";
import { useI18n } from "../i18n";
import { Logo } from "./Nav";

export function Footer() {
  const { t, lang } = useI18n();
  const [email, setEmail] = useState("");
  const [hp, setHp] = useState("");
  const [note, setNote] = useState("");

  async function subscribe(event: FormEvent) {
    event.preventDefault();
    setNote("");
    const response = await fetch("/api/email/subscribe.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, language: lang, website: hp }),
    });
    if (response.ok) setNote(t.footer.newsOk);
  }

  return (
    <footer className="footer wrap">
      <Logo />
      <form className="footer-row" onSubmit={subscribe}>
        <label>
          {t.footer.news}
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <div className="hp" aria-hidden="true">
          <input tabIndex={-1} autoComplete="off" value={hp} onChange={(event) => setHp(event.target.value)} />
        </div>
        <button className="ghost" type="submit">{t.footer.newsBtn}</button>
      </form>
      {note ? <p>{note}</p> : null}
      <div className="footer-row">
        <a href="https://www.odysseusia.com">{t.footer.brand}</a>
        <a href="https://x.com/matheus_no_x">{t.footer.x}</a>
      </div>
      <p className="risk">{t.risk}</p>
    </footer>
  );
}
