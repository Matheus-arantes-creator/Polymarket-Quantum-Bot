import { useI18n } from "../i18n";

export function Faq() {
  const { t } = useI18n();
  return (
    <section id="faq">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.faq.index}</span>
          <h2>{t.faq.title}</h2>
        </div>
        <div className="faq">
          {t.faq.items.map((item) => (
            <details className="qa" key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
