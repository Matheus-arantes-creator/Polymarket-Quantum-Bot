import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";
import { SectionHeading } from "./SectionHeading";

export function Problem() {
  const { t } = useI18n();
  return (
    <section className="section" id="problem" aria-labelledby="problem-title">
      <div className="section-inner">
        <SectionHeading
          id="problem-title"
          index={t.problem.index}
          kicker={t.problem.kicker}
          title={t.problem.title}
        />
        <ol className="ledger">
          {t.problem.items.map((item, index) => (
            <LedgerRow key={item.index} index={index} title={item.title} body={item.body} marker={item.index} />
          ))}
        </ol>
      </div>
    </section>
  );
}

function LedgerRow({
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
      transition={{ duration: 0.6, delay: index * 0.06, ease: [0.22, 1, 0.36, 1] }}
    >
      <span className="idx">{marker}</span>
      <strong className={title === "70%" ? "stat" : undefined}>{title}</strong>
      <p>{body}</p>
    </motion.li>
  );
}
