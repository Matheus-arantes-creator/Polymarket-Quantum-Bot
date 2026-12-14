import type { ReactNode } from "react";
import { Reveal } from "./Reveal";

export function SectionHeading({
  id,
  index,
  kicker,
  title,
  lead,
}: {
  id: string;
  index: string;
  kicker: string;
  title: string;
  lead?: ReactNode;
}) {
  return (
    <Reveal>
      <p className="kicker">
        <span>{index}</span>
        {kicker}
      </p>
      <h2 id={id}>{title}</h2>
      {lead ? <p className="lead">{lead}</p> : null}
    </Reveal>
  );
}
