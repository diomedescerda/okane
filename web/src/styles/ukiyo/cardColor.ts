import type { CardKind } from "../types";

/** Printing pigments, for accounts whose bank has no color of its own. */
const PIGMENTS: Record<CardKind, string> = {
  credit: "#5b3a5e", // 紫 murasaki
  debit: "#2d4f7c", // 藍 ai
  wallet: "#24606a", // 青緑 seiryoku
  loan: "#7a5012", // 黄土 ōdo
  investment: "#2f5d4a", // 松葉 matsuba
  other: "#4a453c", // 墨 sumi
};

type Rgb = [number, number, number];
const INK: Rgb = [22, 41, 74];
const PAPER: Rgb = [242, 232, 208];
const PLUM: Rgb = [112, 40, 82];

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as Rgb;

function luminance(color: Rgb): number {
  const [r, g, b] = color.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * A bank's color as a woodblock pigment: a little paper worked into it, never
 * vermilion (reds turn plum), and either dark or light enough to print on.
 */
export function cardColor(brand: string | null, kind: CardKind): string {
  if (!brand) return PIGMENTS[kind];
  const n = parseInt(brand.replace("#", ""), 16);
  let color: Rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const [r, g, b] = color;
  if (r > 140 && g < r * 0.45 && b < r * 0.65) color = mix(PLUM, color, 0.15);
  color = mix(color, PAPER, 0.1);
  if (luminance(color) > 0.45) color = mix(color, PAPER, 0.2);
  else while (luminance(color) > 0.16) color = mix(color, INK, 0.15);
  return "#" + color.map((c) => c.toString(16).padStart(2, "0")).join("");
}
