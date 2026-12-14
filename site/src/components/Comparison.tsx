import { motion } from "motion/react";
import { useI18n } from "../i18n";
import { PRIVY_ENABLED } from "../privy";
import { navigate } from "../router";
import { useBuy } from "./BuyModal";

export function Comparison() {
  const { t } = useI18n();
  const { openBuy } = useBuy();

  const rows = [
    {
      label: t.comparison.rowSecurity,
      tradyn: t.comparison.tradynSecurity,
      manual: t.comparison.manualSecurity,
      telegram: t.comparison.telegramSecurity,
    },
    {
      label: t.comparison.row24h,
      tradyn: t.comparison.tradyn24h,
      manual: t.comparison.manual24h,
      telegram: t.comparison.telegram24h,
    },
    {
      label: t.comparison.rowPrice,
      tradyn: t.comparison.tradynPrice,
      manual: t.comparison.manualPrice,
      telegram: t.comparison.telegramPrice,
    },
    {
      label: t.comparison.rowInstall,
      tradyn: t.comparison.tradynInstall,
      manual: t.comparison.manualInstall,
      telegram: t.comparison.telegramInstall,
    },
  ];

  return (
    <section id="comparar">
      <div className="wrap">
        <div className="section-head">
          <span className="index">{t.comparison.index}</span>
          <h2>{t.comparison.title}</h2>
          <p className="lead">{t.comparison.lead}</p>
        </div>
        <motion.div
          className="comparison-wrap"
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.4 }}
        >
          <table className="comparison-table">
            <thead>
              <tr>
                <th></th>
                <th>{t.comparison.colTradyn}</th>
                <th>{t.comparison.colManual}</th>
                <th>{t.comparison.colTelegram}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.label}>
                  <td className="row-label">{row.label}</td>
                  <td className="col-tradyn">{row.tradyn}</td>
                  <td>{row.manual}</td>
                  <td>{row.telegram}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {/* Stacked view for narrow viewports */}
          <div className="comparison-stacked">
            {rows.map((row) => (
              <div className="comparison-stacked-row" key={row.label}>
                <p className="stacked-label">{row.label}</p>
                <div className="stacked-cols">
                  <div className="stacked-col stacked-tradyn">
                    <span className="stacked-col-head">{t.comparison.colTradyn}</span>
                    <p>{row.tradyn}</p>
                  </div>
                  <div className="stacked-col">
                    <span className="stacked-col-head">{t.comparison.colManual}</span>
                    <p>{row.manual}</p>
                  </div>
                  <div className="stacked-col">
                    <span className="stacked-col-head">{t.comparison.colTelegram}</span>
                    <p>{row.telegram}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </motion.div>
        <div className="section-cta">
          {PRIVY_ENABLED ? (
            <button className="btn" type="button" onClick={() => openBuy("1d")}>
              {t.comparison.cta}
            </button>
          ) : (
            <a
              className="btn"
              href="/#planos"
              onClick={(event) => {
                event.preventDefault();
                navigate("/#planos");
              }}
            >
              {t.comparison.cta}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
