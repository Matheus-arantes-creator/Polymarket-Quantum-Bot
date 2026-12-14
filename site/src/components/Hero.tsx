import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { asset } from "../asset";
import { GITHUB, WAITLIST, X } from "../links";
import { useI18n } from "../i18n";
import { ExternalLink } from "./ExternalLink";
import { PanelMock } from "./PanelMock";

export function Hero() {
  const { t } = useI18n();
  const reduce = useReducedMotion();
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || reduce) return;
    video.muted = true;
    video.defaultMuted = true;
    video.play().catch(() => undefined);
  }, [reduce]);

  const rise = (delay: number) =>
    reduce
      ? {}
      : {
          initial: { opacity: 0, y: 16 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <section className="hero" id="top" aria-labelledby="hero-title">
      <div className="hero-media" aria-hidden="true">
        {reduce ? (
          <img src={asset("hero/poster.jpg")} alt="" />
        ) : (
          <video
            ref={videoRef}
            autoPlay
            muted
            loop
            playsInline
            poster={asset("hero/poster.jpg")}
            preload="metadata"
          >
            <source src={asset("hero/hero.webm")} type="video/webm" />
            <source src={asset("hero/hero.mp4")} type="video/mp4" />
          </video>
        )}
        <div className="hero-scrim" />
      </div>
      <div className="hero-grid">
        <div className="hero-copy">
          <motion.p className="eyebrow" {...rise(0.05)}>
            {t.hero.mark}
          </motion.p>
          <motion.h1 id="hero-title" {...rise(0.12)}>
            {t.hero.titleLead} <em>{t.hero.titleEm}</em>
          </motion.h1>
          <motion.p className="hero-sub" {...rise(0.2)}>
            {t.hero.sub}
          </motion.p>
          <motion.div className="hero-actions" {...rise(0.28)}>
            <ExternalLink className="btn btn-solid" href={GITHUB}>
              {t.hero.github}
            </ExternalLink>
            <ExternalLink className="btn btn-line" href={WAITLIST}>
              {t.hero.waitlist}
            </ExternalLink>
            <ExternalLink className="btn btn-quiet" href={X}>
              {t.hero.x}
            </ExternalLink>
          </motion.div>
        </div>
        <PanelMock />
      </div>
    </section>
  );
}
