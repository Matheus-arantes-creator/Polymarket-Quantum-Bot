import type { ReactNode } from "react";
import { useI18n } from "../i18n";

export function ExternalLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <a className={className} href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> ({t.opensNewTab})</span>
    </a>
  );
}
