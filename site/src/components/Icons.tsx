import type { BotIcon } from "../config/bots";

export function BotGlyph({ name }: { name: BotIcon }) {
  const common = {
    width: 28,
    height: 28,
    viewBox: "0 0 32 32",
    fill: "none",
    stroke: "#35C9C0",
    strokeWidth: 1.6,
    "aria-hidden": true as const,
  };
  if (name === "scales") {
    return (
      <svg {...common}>
        <path d="M16 6v20M8 10h16M8 10l-4 8h8l-4-8zm16 0l-4 8h8l-4-8z" />
      </svg>
    );
  }
  if (name === "drop") {
    return (
      <svg {...common}>
        <path d="M16 5c4 6 8 9 8 14a8 8 0 0 1-16 0c0-5 4-8 8-14z" />
      </svg>
    );
  }
  if (name === "spread") {
    return (
      <svg {...common}>
        <path d="M6 22l6-8 4 4 8-12" />
        <path d="M6 26h20" />
      </svg>
    );
  }
  if (name === "flag") {
    return (
      <svg {...common}>
        <path d="M8 28V5m0 0h14l-3 5 3 5H8" />
      </svg>
    );
  }
  if (name === "whale") {
    return (
      <svg {...common}>
        <path d="M6 18c2-6 8-8 14-6 2 4 6 4 6 8-6 2-14 2-20-2zM22 12c1-3 4-4 4-4" />
      </svg>
    );
  }
  if (name === "shield") {
    return (
      <svg {...common}>
        <path d="M16 4l10 4v8c0 6-4 10-10 12C10 26 6 22 6 16V8l10-4z" />
      </svg>
    );
  }
  if (name === "spark") {
    return (
      <svg {...common}>
        <path d="M16 4l2 8 8 2-8 2-2 8-2-8-8-2 8-2 2-8z" />
      </svg>
    );
  }
  if (name === "wave") {
    return (
      <svg {...common}>
        <path d="M4 18c3-6 6 6 10 0s7 6 14 0" />
        <path d="M4 24c3-4 6 4 10 0s7 4 14 0" />
      </svg>
    );
  }
  if (name === "cloud") {
    return (
      <svg {...common}>
        <path d="M10 24h12a5 5 0 0 0 1-10 7 7 0 0 0-13-2 4 4 0 0 0 0 12z" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="8" cy="16" r="3" />
      <circle cx="24" cy="8" r="3" />
      <circle cx="24" cy="24" r="3" />
      <path d="M11 15l10-6M11 17l10 6" />
    </svg>
  );
}
