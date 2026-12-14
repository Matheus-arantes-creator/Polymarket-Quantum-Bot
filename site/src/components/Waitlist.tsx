import { WAITLIST } from "../links";
import { useI18n } from "../i18n";
import { ExternalLink } from "./ExternalLink";
import { SectionHeading } from "./SectionHeading";

export function Waitlist() {
  const { t } = useI18n();
  return (
    <section className="section waitlist" id="waitlist" aria-labelledby="waitlist-title">
      <div className="section-inner">
        <SectionHeading
          id="waitlist-title"
          index={t.waitlist.index}
          kicker={t.waitlist.kicker}
          title={t.waitlist.title}
          lead={t.waitlist.body}
        />
        <ExternalLink className="btn btn-solid" href={WAITLIST}>
          {t.waitlist.cta}
        </ExternalLink>
      </div>
    </section>
  );
}
