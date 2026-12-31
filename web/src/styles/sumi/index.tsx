import crest from "../../assets/brand/crest-sumi.png";
import type { IconName } from "../../components/NavIcon";
import { maskMark, play } from "../effects";
import { JACKPOT } from "../jackpot";
import type { CardKind, StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

const INK = "#1a1a1a";
const PAPER = "#f5f0e8";
const PINE = "#14402a";
const PLUM = "#7a3b5e";
const BRUSH = '"Yuji Syuku", "Hiragino Mincho ProN", "Noto Serif JP", serif';

/** A drop of ink, its edge feathered by the paper. */
const BLOT = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'><filter id='f' x='-20%' y='-20%' width='140%' height='140%'><feTurbulence type='fractalNoise' baseFrequency='.04' numOctaves='4'/><feDisplacementMap in='SourceGraphic' scale='38'/></filter><circle cx='100' cy='100' r='76' fill='${INK}' filter='url(#f)'/></svg>`,
)}")`;

function add(parent: HTMLElement, style: Partial<CSSStyleDeclaration>, text = ""): HTMLElement {
  const el = document.createElement("span");
  el.textContent = text;
  Object.assign(el.style, { position: "absolute", display: "block", ...style });
  parent.append(el);
  return el;
}

/** The logo seal in paper white, in the middle of the flooded screen. */
function addSeal(layer: HTMLElement): HTMLElement {
  const mask = `url("${crest}") center / contain no-repeat`;
  const el = add(layer, {
    left: "50%",
    top: "50%",
    width: "128px",
    height: "128px",
    margin: "-64px",
    background: PAPER,
  });
  el.style.setProperty("mask", mask);
  el.style.setProperty("-webkit-mask", mask);
  return el;
}

/** Ink drops in three places and spreads until the screen is black. */
async function closeScene(layer: HTMLElement): Promise<void> {
  const drops = [
    ["18%", "78%", 0],
    ["84%", "22%", 60],
    ["48%", "46%", 110],
  ] as const;
  const blots = drops.map(([left, top, delay]) =>
    play(
      add(layer, {
        left,
        top,
        width: "230vmax",
        height: "230vmax",
        margin: "-115vmax",
        background: `${BLOT} center / contain no-repeat`,
      }),
      [{ scale: 0.02, opacity: 0.5 }, { scale: 1, opacity: 1 }],
      { duration: 390, delay, easing: "cubic-bezier(0.4, 0, 0.7, 0.6)", fill: "both" },
    ),
  );
  await Promise.all([
    ...blots,
    play(layer, [{ background: "transparent" }, { background: "transparent", offset: 0.75 }, { background: INK }], {
      duration: 500,
      fill: "both",
    }),
    play(addSeal(layer), [{ opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0)" }], {
      duration: 240,
      delay: 260,
      fill: "both",
    }),
  ]);
}

/** The ink thins to a wash and soaks away. */
async function openScene(layer: HTMLElement): Promise<void> {
  layer.style.background = INK;
  const mark = addSeal(layer);
  await Promise.all([
    play(mark, [{ scale: 1, filter: "blur(0)" }, { scale: 1.35, filter: "blur(14px)" }], {
      duration: 500,
      easing: "ease-in",
      fill: "both",
    }),
    play(layer, [{ opacity: 1 }, { opacity: 0.75, offset: 0.35 }, { opacity: 0 }], {
      duration: 500,
      easing: "ease-in-out",
      fill: "both",
    }),
  ]);
}

/** The old page bleeds out while the new one dries into focus. */
const changePage: StyleDef["motion"]["changePage"] = (page, leaving) => {
  const ghost = leaving?.("ghost-room");
  if (ghost) {
    void play(ghost, [{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(9px)" }], {
      duration: 320,
      easing: "ease-out",
      fill: "forwards",
    });
  }
  void play(page, [{ opacity: 0, filter: "blur(12px)" }, { opacity: 1, filter: "blur(0)" }], {
    duration: 620,
    delay: 80,
    easing: "ease-out",
    fill: "backwards",
  });
};

/** 済 pressed hard onto the page; 完 when the inbox is cleared. */
async function celebrate(layer: HTMLElement, _from: DOMRect, count: number): Promise<void> {
  const done = count >= JACKPOT;
  const color = done ? PLUM : PINE;
  const size = done ? 168 : 128;
  const place = {
    left: "50%",
    top: "40%",
    width: `${size}px`,
    height: `${size}px`,
    margin: `${-size / 2}px`,
  };
  const wash = add(layer, { ...place, background: `${BLOT} center / contain no-repeat`, opacity: "0" });
  const hanko = add(
    layer,
    {
      ...place,
      display: "grid",
      placeItems: "center",
      background: color,
      color: PAPER,
      font: `${size * 0.68}px/1 ${BRUSH}`,
      borderRadius: "16% 22% 14% 24% / 22% 14% 24% 16%",
      boxShadow: `inset 0 0 0 4px ${color}, inset 0 0 0 7px ${PAPER}`,
      rotate: "-7deg",
      opacity: "0",
    },
    done ? "完" : "済",
  );
  await Promise.all([
    play(
      wash,
      [
        { scale: 0.6, opacity: 0 },
        { scale: 1.1, opacity: 0, offset: 0.16 },
        { scale: 1.6, opacity: 0.16, offset: 0.3 },
        { scale: 2.3, opacity: 0 },
      ],
      { duration: 1200, easing: "ease-out" },
    ),
    play(
      hanko,
      [
        { scale: 2.4, opacity: 0, filter: "blur(6px)" },
        { scale: 0.94, opacity: 1, filter: "blur(0)", offset: 0.18 },
        { scale: 1, opacity: 1, offset: 0.26 },
        { opacity: 0.95, filter: "blur(0)", offset: 0.78 },
        { opacity: 0, filter: "blur(5px)" },
      ],
      { duration: 1200 },
    ),
  ]);
}

/** One brushed character stands for each room. */
const glyph = (char: string) => (
  <text
    x="12"
    y="12.5"
    textAnchor="middle"
    dominantBaseline="central"
    fontSize="23"
    fontFamily={BRUSH}
    fill="currentColor"
    stroke="none"
  >
    {char}
  </text>
);

const icons: Partial<Record<IconName, ReturnType<typeof glyph>>> = {
  overview: glyph("全"),
  inbox: glyph("受"),
  transactions: glyph("帳"),
  accounts: glyph("財"),
  banks: glyph("銀"),
  rules: glyph("則"),
};

const SEALS: Record<CardKind, string> = {
  credit: "信",
  debit: "預",
  wallet: "財",
  loan: "借",
  investment: "株",
  other: "金",
};

function CardArt({ kind }: { kind: CardKind }) {
  return (
    <span aria-hidden="true" className="sumi-seal">
      {SEALS[kind]}
    </span>
  );
}

/** Pigments for banks without a color: plum, indigo, wisteria, ochre, pine, stone. */
const PIGMENTS: Record<CardKind, string> = {
  credit: PLUM,
  debit: "#23475e",
  wallet: "#5c4a78",
  loan: "#8a6a2a",
  investment: PINE,
  other: "#575654",
};

function mix(a: string, b: string, amount: number): string {
  const [x, y] = [a, b].map((hex) => parseInt(hex.slice(1), 16));
  return `#${[16, 8, 0]
    .map((shift) =>
      Math.round(((x >> shift) & 255) * (1 - amount) + ((y >> shift) & 255) * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The bank's color, ground down with ink. Vermilion reds turn to plum. */
function cardColor(brand: string | null, kind: CardKind): string {
  if (!brand) return PIGMENTS[kind];
  const hex = brand.startsWith("#") ? brand : `#${brand}`;
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (r > 140 && r > g * 1.7 && r > b * 1.4) return mix(hex, PLUM, 0.8);
  const light = (0.3 * r + 0.6 * g + 0.1 * b) / 255;
  return mix(hex, INK, Math.min(0.55, 0.15 + light * 0.45));
}

export const sumi: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: maskMark(crest),
  icons,
  CardArt,
  cardColor,
  motion: {
    changePage,
    closeScene,
    openScene,
    celebrate,
    tally: { frames: 22, frameMs: 40, ease: (p) => 1 - (1 - p) ** 3 },
  },
};
