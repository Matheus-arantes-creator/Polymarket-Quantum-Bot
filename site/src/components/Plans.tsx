import { GITHUB, WAITLIST } from "../links";
import { useI18n } from "../i18n";
import { ExternalLink } from "./ExternalLink";
import { Reveal } from "./Reveal";
import { SectionHeading } from "./SectionHeading";

export function Plans() {
  const { t } = useI18n();
  return (
    <section className="section section-alt" id="plans" aria-labelledby="plans-title">
      <div className="section-inner">
        <SectionHeading
          id="plans-title"
          index={t.plans.index}
          kicker={t.plans.kicker}
          title={t.plans.title}
          lead={t.plans.lead}
        />
        <div className="plans">
          {t.plans.items.map((plan) => (
            <Reveal key={plan.name}>
              <article className={plan.cta === "soon" ? "plan plan-soon" : "plan"}>
                <div className="plan-top">
                  <h3>{plan.name}</h3>
                  <span className="badge">{plan.status}</span>
                </div>
                <p className="plan-price">
                  <span>{plan.price}</span>
                  <small>{plan.period}</small>
                </p>
                <ul>
                  {plan.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
                {plan.cta === "soon" ? (
                  <span className="btn btn-soon">{plan.ctaLabel}</span>
                ) : (
                  <ExternalLink className="btn btn-line" href={plan.cta === "github" ? GITHUB : WAITLIST}>
                    {plan.ctaLabel}
                  </ExternalLink>
                )}
              </article>
            </Reveal>
          ))}
        </div>
        <Reveal>
          <aside className="fee">
            <p className="label">{t.plans.feeLabel}</p>
            <p className="fee-value">{t.plans.feeValue}</p>
            <p>{t.plans.fee}</p>
          </aside>
        </Reveal>
      </div>
    </section>
  );
}
