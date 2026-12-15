import { shown, useCatalog } from "../catalog";
import { useBuy } from "../components/BuyModal";
import { RISK } from "../components/SiteFrame";
import { usd } from "../live/feed";
import { useEffect, useRef } from "react";

function perDay(amount: number, days: number): string {
  return `${usd(amount / days)} por dia`;
}

export function PlansPage() {
  const catalog = useCatalog();
  const { openBuy } = useBuy();
  const founder = catalog.fromApi && catalog.founderActive && catalog.slotsLeft > 0;
  const ratio = catalog.slotsTotal > 0 ? Math.max(0, Math.min(1, catalog.slotsLeft / catalog.slotsTotal)) : 0;
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    const plan = new URLSearchParams(window.location.search).get("plano");
    if (plan === "1d" || plan === "7d" || plan === "30d" || plan === "90d") {
      opened.current = true;
      openBuy(plan);
    }
  }, [openBuy]);
  return (
    <section className="wrap section">
      <h1>Planos</h1>
      {founder ? (
        <>
          <p>{catalog.slotsLeft} de {catalog.slotsTotal} vagas de fundador restantes</p>
          <div className="slotbar" aria-hidden="true"><span style={{ width: `${ratio * 100}%` }} /></div>
        </>
      ) : null}
      <div className="grid-4">
        {catalog.plans.map((plan) => {
          const price = shown(plan, catalog);
          const full = plan.id === "1d" ? "5 robôs" : "10 robôs";
          return (
            <article className="plan" key={plan.id}>
              <h2>{plan.days === 1 ? "1 dia" : `${plan.days} dias`}</h2>
              {plan.id === "90d" ? <p className="tag">Melhor valor</p> : null}
              <p className="price">
                {price.compareAt != null ? <s>{usd(price.compareAt)}</s> : null}
                {usd(price.amount)}
              </p>
              <p className="muted">{perDay(price.amount, plan.days)}</p>
              <ul>
                <li>{full}, sem instalar nada</li>
                <li>{plan.days === 1 ? "1 dia de acesso" : `${plan.days} dias de acesso`}</li>
                <li>Sem renovação automática</li>
              </ul>
              <button className="btn" type="button" onClick={() => openBuy(plan.id)}>Assinar</button>
            </article>
          );
        })}
      </div>
      <p>{catalog.fromApi ? "Assinantes não pagam nenhuma taxa extra por ordem." : "Os preços desta tela vêm da tabela local até a conta responder."}</p>
      <div className="trust">
        <article><h3>Sua carteira</h3><p>Seu dinheiro fica na sua carteira.</p></article>
        <article><h3>Sem saque</h3><p>O Tradyn não consegue sacar.</p></article>
        <article><h3>Revogável</h3><p>Você revoga a autorização com um clique.</p></article>
        <article><h3>Confirmação</h3><p>Pagamento confirmado automaticamente.</p></article>
        <article><h3>Suporte</h3><p>tradyn@odysseusia.com</p></article>
      </div>
      <h2>Tradyn, fazer na mão, bot de Telegram</h2>
      <table className="compare">
        <thead>
          <tr><th> </th><th>Tradyn</th><th>Na mão</th><th>Bot de Telegram</th></tr>
        </thead>
        <tbody>
          <tr><td>Onde roda</td><td>No painel, sem instalar</td><td>Você acompanha o mercado</td><td>Depende do bot e do celular</td></tr>
          <tr><td>Dinheiro</td><td>Fica na sua carteira</td><td>Fica na sua carteira</td><td>Muitos pedem acesso amplo</td></tr>
          <tr><td>Saque</td><td>O Tradyn não saca</td><td>Só você</td><td>Você precisa conferir</td></tr>
          <tr><td>Tempo</td><td>24 horas, enquanto o plano vale</td><td>Quando você está olhando</td><td>Varia</td></tr>
        </tbody>
      </table>
      <div className="faq">
        <details open><summary>Pago alguma taxa por ordem?</summary><p>O assinante não paga taxa extra do Tradyn. Podem existir as taxas normais da própria Polymarket.</p></details>
        <details><summary>Renova sozinho?</summary><p>Não. O plano acaba na data e não cobra de novo.</p></details>
        <details><summary>O que acontece quando as vagas de fundador acabam?</summary><p>O preço de fundador sai da tela e fica o preço cheio.</p></details>
        <details><summary>Posso parar?</summary><p>Sim. Você revoga a autorização no painel e o acesso acaba com o plano.</p></details>
      </div>
      <p className="risk">{RISK}</p>
    </section>
  );
}
