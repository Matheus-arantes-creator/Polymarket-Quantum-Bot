import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";
import { SectionHeading } from "./SectionHeading";

export function Difference() {
  const { t } = useI18n();
  return (
    <section className="section" id="difference" aria-labelledby="difference-title">
      <div className="section-inner">
        <SectionHeading
          id="difference-title"
          index={t.difference.index}
          kicker={t.difference.kicker}
          title={t.difference.title}
        />
        <ol className="diff">
          {t.difference.items.map((item, index) => (
            <DiffRow key={item.index} index={index} marker={item.index} title={item.title} body={item.body} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function DiffRow({
  index,
  marker,
  title,
  body,
}: {
  index: number;
  marker: string;
  title: string;
  body: string;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.li
      initial={reduce ? undefined : { opacity: 0, y: 16 }}
      whileInView={reduce ? undefined : { opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -8% 0px" }}
      transition={{ duration: 0.6, delay: index * 0.05, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="idx">{marker}</span>
      <div>
        <h3>{title}</h3>
        <p>{body}</p>
      </div>
    </motion.li>
  );
}
