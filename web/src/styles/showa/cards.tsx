import type { CardKind } from "../types";

/** The character printed in the middle of each matchbox label. */
const EMBLEM: Record<CardKind, string> = {
  credit: "信", // 信用: credit
  debit: "普", // 普通預金: everyday account
  wallet: "財", // 財布: wallet
  loan: "借", // 借入: loan
  investment: "株", // 株: shares
  other: "金", // 金: money
};

/** A scalloped rosette around (50, 50), like the edge of a printed label. */
const ROSETTE = Array.from({ length: 16 }, (_, i) => {
  const at = (step: number, radius: number) => {
    const angle = (step / 16) * 2 * Math.PI;
    return `${(50 + radius * Math.cos(angle)).toFixed(2)} ${(50 + radius * Math.sin(angle)).toFixed(2)}`;
  };
  return `${i === 0 ? `M${at(0, 43)}` : ""}Q${at(i + 0.5, 53)} ${at(i + 1, 43)}`;
}).join("");

export function CardArt({ kind }: { kind: CardKind }) {
  return (
    <svg viewBox="0 0 104 104" aria-hidden="true" className="h-[15cqw] w-auto shrink-0">
      <path d={ROSETTE} transform="translate(4 4)" fill="#2b2118" />
      <path d={ROSETTE} fill="#e7a82f" stroke="#2b2118" strokeWidth="3" />
      <circle cx="50" cy="50" r="33" fill="#fbf3da" stroke="#2b2118" strokeWidth="3" />
      <circle cx="50" cy="50" r="28" fill="none" stroke="#2b2118" strokeWidth="1.5" strokeDasharray="1 5" strokeLinecap="round" />
      <text
        x="50"
        y="51"
        textAnchor="middle"
        dominantBaseline="central"
        fill="#2b2118"
        fontSize="36"
        fontFamily='"Reggae One", sans-serif'
        lang="ja"
      >
        {EMBLEM[kind]}
      </text>
    </svg>
  );
}

// The inks of the print shop, for banks without a color of their own.
const INK: Record<CardKind, string> = {
  credit: "#4a382a",
  debit: "#2d5f7c",
  wallet: "#71466a",
  loan: "#8c4a1e",
  investment: "#5d6b2c",
  other: "#5a5044",
};

/**
 * A bank's color as if printed on paper: a little less saturated, never too
 * pale or too dark, and reds turned to brick brown (this style has no red).
 */
function printed(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta + 6) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
  }
  let light = (max + min) / 2;
  let saturation = delta ? delta / (1 - Math.abs(2 * light - 1)) : 0;
  saturation = Math.min(saturation, 0.66);
  light = Math.min(Math.max(light, 0.2), 0.58);
  // Yellows go to mustard: toned down like the rest they turn olive.
  if (saturation > 0.5 && hue >= 36 && hue < 64) {
    hue = 41;
    saturation = 0.8;
    light = 0.55;
  }
  if (saturation > 0.2 && (hue < 18 || hue > 335)) {
    hue = 24;
    light = Math.min(light, 0.34);
  }
  const a = saturation * Math.min(light, 1 - light);
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

export function cardColor(brand: string | null, kind: CardKind): string {
  return brand ? printed(brand.startsWith("#") ? brand : `#${brand}`) : INK[kind];
}
