import { useI18n } from "../i18n";

export function How() {
  const { t } = useI18n();
  return (
    <section id="como">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.how.index}</span>
          <h2>{t.how.title}</h2>
          <p className="lead">{t.how.lead}</p>
        </div>
        <div className="steps">
          {t.how.steps.map((step, index) => (
            <article className="step" key={step.title}>
              <b>0{index + 1}</b>
              <div>
                <h3>{step.title}</h3>
                <p>{step.body}</p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
