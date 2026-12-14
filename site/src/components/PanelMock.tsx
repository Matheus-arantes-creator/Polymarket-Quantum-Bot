import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../i18n";

export function PanelMock() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const panel = t.panel;

  return (
    <motion.aside
      className="panel"
      aria-label={panel.badge}
      initial={reduce ? undefined : { opacity: 0, y: 24 }}
      animate={reduce ? undefined : { opacity: 1, y: 0 }}
      transition={{ duration: 0.8, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="panel-bar">
        <span>{panel.desk}</span>
        <span className="badge">{panel.badge}</span>
      </div>
      <div className="panel-body">
        <p className="panel-market">{panel.market}</p>
        <p className="panel-question">{panel.question}</p>
        <div className="panel-split">
          <div>
            <p className="label">{panel.price}</p>
            <Meter name={panel.yes} price={panel.yesPrice} tone="yes" width="64%" />
            <Meter name={panel.no} price={panel.noPrice} tone="no" width="36%" />
            <p className="sample">{panel.sample}</p>
          </div>
          <div>
            <p className="label">{panel.ruleLabel}</p>
            <p className="rule">{panel.rule}</p>
            <p className="label">{panel.sourceLabel}</p>
            <p className="source">{panel.source}</p>
            <p className="label">{panel.orderLabel}</p>
            <p className="order">{panel.order}</p>
          </div>
        </div>
      </div>
    </motion.aside>
  );
}

function Meter({
  name,
  price,
  tone,
  width,
}: {
  name: string;
  price: string;
  tone: "yes" | "no";
  width: string;
}) {
  const reduce = useReducedMotion();
  return (
    <div className="meter">
      <div className="meter-row">
        <span className={tone}>{name}</span>
        <span className="mono">{price}</span>
      </div>
      <div className="meter-track" aria-hidden="true">
        <motion.span
          className={`meter-fill ${tone}`}
          initial={reduce ? { width } : { width: 0 }}
          whileInView={{ width }}
          viewport={{ once: true }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </div>
    </div>
  );
}
