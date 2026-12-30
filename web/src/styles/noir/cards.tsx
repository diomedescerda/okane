import { useId } from "react";

import type { CardKind } from "../types";

/** Engraved gold for the middle of the metal cards. */

/** Gold leaf as an SVG paint; each drawing needs its own id. */
function Gilt({ id }: { id: string }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#f1dfae" />
      <stop offset="0.45" stopColor="#c9a96a" />
      <stop offset="0.7" stopColor="#94784a" />
      <stop offset="1" stopColor="#e3cc94" />
    </linearGradient>
  );
}

function Chip({ paint }: { paint: string }) {
  return (
    <>
      <rect x="0.5" y="0.5" width="43" height="33" rx="6" fill={paint} />
      <path
        d="M15 .5V9q0 3 3 3h8q3 0 3-3V.5M15 33.5V25q0-3 3-3h8q3 0 3 3v8.5M18 12v10M26 12v10M.5 12H18M.5 22H18M26 12h17.5M26 22h17.5"
        fill="none"
        stroke="#3a2f18"
        strokeWidth="0.9"
      />
    </>
  );
}

/** Interlaced ellipses, like the engraving on a banknote. */
function Rosette({ paint, petals }: { paint: string; petals: number }) {
  return (
    <g fill="none" stroke={paint} strokeWidth="0.5">
      {Array.from({ length: petals }, (_, i) => (
        <ellipse key={i} cx="24" cy="24" rx="23" ry="8.5" transform={`rotate(${(i * 180) / petals} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="3" />
    </g>
  );
}

export function NoirCardArt({ kind }: { kind: CardKind }) {
  const id = useId();
  const paint = `url(#${id})`;
  const defs = (
    <defs>
      <Gilt id={id} />
    </defs>
  );

  if (kind === "credit" || kind === "debit") {
    return (
      <>
        <svg viewBox="0 0 44 34" className="h-[9.5cqw] w-auto" aria-hidden="true">
          {defs}
          <Chip paint={paint} />
        </svg>
        <svg viewBox="0 0 24 24" className="h-[7cqw] w-auto" aria-hidden="true">
          <path
            d="M6 8.5a5 5 0 0 1 0 7M10 6a9 9 0 0 1 0 12M14 3.5a13 13 0 0 1 0 17"
            fill="none"
            stroke="#c9a96a"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </svg>
      </>
    );
  }
  if (kind === "investment") {
    return (
      // In user space: a box gradient paints nothing on a straight line.
      <svg viewBox="0 0 96 40" className="h-[11cqw] w-auto" aria-hidden="true">
        <defs>
          <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="96" y2="40">
            <stop offset="0" stopColor="#94784a" />
            <stop offset="1" stopColor="#f1dfae" />
          </linearGradient>
        </defs>
        <path d="M1 39H95M1 27H95M1 15H95" fill="none" stroke="#c9a96a" strokeOpacity="0.25" strokeWidth="0.6" />
        <path
          d="M1 34C14 33 18 25 30 27S48 30 58 20 76 17 93 4"
          fill="none"
          stroke={paint}
          strokeWidth="1.4"
          strokeLinecap="round"
        />
        <circle cx="93" cy="4" r="2.4" fill="#f1dfae" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" className="h-[14cqw] w-auto" aria-hidden="true">
      {defs}
      <Rosette paint="#c9a96a" petals={kind === "wallet" ? 6 : 12} />
      <circle cx="24" cy="24" r="23.5" fill="none" stroke={paint} strokeWidth="0.8" />
    </svg>
  );
}

/** Dark metals for accounts whose bank has no color of its own. */
const METAL: Record<CardKind, string> = {
  credit: "#1c1a20",
  debit: "#171b1d",
  wallet: "#1d1a22",
  loan: "#1f1b16",
  investment: "#161c1a",
  other: "#1a1a1b",
};

/** A dark metal that keeps a faint tint of the bank's color. Reds turn to plum: no red here. */
export function noirCardColor(brand: string | null, kind: CardKind): string {
  if (!brand) return METAL[kind];
  const n = parseInt(brand.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => c / 255);
  const max = Math.max(r, g, b);
  const spread = max - Math.min(r, g, b);
  if (spread < 0.08) return METAL[kind];
  let hue =
    60 * (max === r ? (g - b) / spread + (g < b ? 6 : 0) : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4);
  if (hue < 20 || hue > 335) hue = 295;
  return hslToHex(hue, 0.24, 0.13);
}

function hslToHex(h: number, s: number, l: number): string {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
