import crest from "../../assets/brand/crest.svg";
import { screenPoint, type Ghost, type Step } from "../../lib/motion";
import { maskMark, particles, play, stamp } from "../effects";
import { JACKPOT } from "../jackpot";
import type { StyleDef } from "../types";
import { cardColor, CardArt } from "./cards";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

const BOUNCE = "cubic-bezier(0.3, 1.35, 0.5, 1)";

/** The next leaf of the passbook swings in while the old one is flicked away. */
function changePage(page: HTMLElement, leaving: Ghost | null, step: Step) {
  const { x, y } = step.x || step.y ? step : { x: 1, y: 0 };
  const tilt = (x || y) * 4;
  const old = leaving?.("ghost-room");
  old?.animate(
    [
      { translate: "0 0", rotate: "0deg", opacity: 1 },
      { translate: `${-x * 30}% ${-y * 12}vh`, rotate: `${-tilt}deg`, opacity: 0 },
    ],
    { duration: 220, easing: "ease-in", fill: "forwards" },
  );
  const middle = screenPoint(page, 0.5, 0.8);
  void play(
    page,
    [
      { translate: `${x * 100}% ${y * 45}vh`, rotate: `${tilt}deg`, opacity: 0, transformOrigin: middle },
      { opacity: 1, offset: 0.4 },
      { translate: "0 0", rotate: "0deg", opacity: 1, transformOrigin: middle },
    ],
    { duration: 440, delay: 40, easing: BOUNCE, fill: "backwards" },
  );
}

/** The cover of the passbook, which the scene changes slide across the screen. */
function cover(layer: HTMLElement): HTMLElement {
  const sheet = document.createElement("div");
  sheet.className = "showa-cover";
  const label = document.createElement("div");
  label.className = "showa-cover-label";
  const mark = document.createElement("i");
  mark.style.setProperty("--seal", `url("${crest}")`);
  const title = document.createElement("b");
  title.textContent = "貯金通帳";
  const word = document.createElement("small");
  word.textContent = "おかね";
  label.append(mark, title, word);
  sheet.append(label);
  layer.append(sheet);
  return sheet;
}

/** An ink stamp on a disc of paper, so it reads over anything. */
function inkStamp(layer: HTMLElement, text: string, color: string, size: number) {
  const done = stamp(layer, { text, color, size, font: '"Reggae One", sans-serif', duration: 1100 });
  const disc = layer.lastElementChild as HTMLElement;
  disc.style.background = "#fbf3da";
  disc.style.boxShadow = `inset 0 0 0 4px #fbf3da, inset 0 0 0 7px ${color}, 6px 6px 0 #e7a82f`;
  return done;
}

export const showa: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: maskMark(crest),
  CardArt,
  cardColor,
  motion: {
    changePage,
    closeScene: (layer) =>
      play(
        cover(layer),
        { translate: ["112% 0", "0 0"], rotate: ["5deg", "0deg"] },
        { duration: 440, easing: "cubic-bezier(0.25, 1.15, 0.5, 1)", fill: "both" },
      ),
    openScene: (layer) =>
      play(
        cover(layer),
        { translate: ["0 0", "-115% 0"], rotate: ["0deg", "-6deg"] },
        { duration: 380, delay: 100, easing: "cubic-bezier(0.55, -0.2, 0.7, 0.4)", fill: "both" },
      ),
    celebrate: async (layer, from, count) => {
      const all = count >= JACKPOT;
      await Promise.all([
        // 得: a gain. 満: the passbook is up to date, nothing left in the inbox.
        inkStamp(layer, all ? "満" : "得", "#1f6f68", all ? 150 : 116),
        particles(layer, from, { glyph: "★", color: "#e7a82f", amount: all ? 18 : 9, height: all ? 260 : 150 }),
      ]);
    },
    tally: { frames: 16, frameMs: 34, ease: (p) => 1 - (1 - p) ** 3 },
  },
};
