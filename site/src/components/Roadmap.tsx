import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";
import { SectionHeading } from "./SectionHeading";

export function Roadmap() {
  const { t } = useI18n();
  return (
    <section className="section" id="roadmap" aria-labelledby="roadmap-title">
      <div className="section-inner">
        <SectionHeading
          id="roadmap-title"
          index={t.roadmap.index}
          kicker={t.roadmap.kicker}
          title={t.roadmap.title}
          lead={t.roadmap.lead}
        />
        <ol className="road">
          {t.roadmap.items.map((item, index) => (
            <RoadRow key={item.name} index={index} name={item.name} body={item.body} planned={t.roadmap.planned} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function RoadRow({
  index,
  name,
  body,
  planned,
}: {
  index: number;
  name: string;
  body: string;
  planned: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={reduce ? undefined : { opacity: 0, y: 16 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.6, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="idx">0{index + 1}</span>
      <div>
        <div className="road-top">
          <h3>{name}</h3>
          <span className="badge">{planned}</span>
        </div>
        <p>{body}</p>
      </div>
    </motion.li>
  );
}
