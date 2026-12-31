import crest from "../../assets/brand/crest.svg";
import { screenPoint, type Ghost } from "../../lib/motion";
import { play, stamp } from "../effects";
import { JACKPOT } from "../jackpot";

const SCENE_MS = 450;
const PAGE = { duration: 650, easing: "cubic-bezier(0.45, 0.05, 0.3, 1)" };
const PETALS = ["#e0b04a", "#c98a9b", "#2d4f7c", "#c29a45", "#e3b7bd"];

/** The new page opens in a circle from where the sun sits, ringed in gold. */
export function sunReveal(page: HTMLElement, leaving: Ghost | null): void {
  const at = screenPoint(page, 0.82, 0.18);
  const x = window.innerWidth * 0.82;
  const y = window.innerHeight * 0.18;
  const reach = Math.hypot(x, window.innerHeight - y);
  const paper = "#f2e8d0";
  void play(
    page,
    [
      { clipPath: `circle(0px at ${at})`, backgroundColor: paper },
      { clipPath: `circle(${reach}px at ${at})`, backgroundColor: paper },
    ],
    PAGE,
  );
  leaving?.("ghost-room").animate({ opacity: [1, 1, 0], offset: [0, 0.5, 1] }, { ...PAGE, fill: "forwards" });

  const ring = document.createElement("div");
  ring.className = "ukiyo-ring";
  ring.setAttribute("aria-hidden", "true");
  document.body.append(ring);
  // Sized rather than scaled, so it keeps the same clock as the clip and stays on its edge.
  const circle = (r: number) => ({ left: `${x - r}px`, top: `${y - r}px`, width: `${2 * r}px`, height: `${2 * r}px` });
  void play(ring, [circle(0), circle(reach)], PAGE).then(() => ring.remove());
}

/** A sheet of sea with a wave crest on each edge, and the sun with the mark on it. */
function tide(layer: HTMLElement): HTMLElement {
  const sheet = document.createElement("div");
  sheet.className = "ukiyo-tide";
  const sun = document.createElement("span");
  sun.className = "ukiyo-sun";
  const mark = document.createElement("span");
  mark.className = "brush-mark";
  const mask = `url("${crest}") center / contain no-repeat`;
  Object.assign(mark.style, { mask, webkitMask: mask });
  sun.append(mark);
  sheet.append(sun);
  layer.append(sheet);
  return sheet;
}

const BELOW = "0 calc(100% + 48px)";
const ABOVE = "0 calc(-100% - 48px)";

export const closeScene = (layer: HTMLElement) =>
  play(tide(layer), { translate: [BELOW, "0 0"] }, { duration: SCENE_MS, easing: "ease-out", fill: "both" });

export const openScene = (layer: HTMLElement) =>
  play(tide(layer), { translate: ["0 0", ABOVE] }, { duration: SCENE_MS, easing: "ease-in", fill: "both" });

function petal(layer: HTMLElement, x: number, y: number, size: number, color: string): HTMLElement {
  const el = document.createElement("span");
  Object.assign(el.style, {
    position: "absolute",
    left: `${x - size / 2}px`,
    top: `${y - size / 2}px`,
    width: `${size}px`,
    height: `${size * 1.15}px`,
    background: color,
    opacity: "0",
  });
  // A cherry petal: round sides, a notch at the tip.
  const s = size;
  el.style.clipPath = `path("M${s * 0.5} ${s * 1.15}C${-s * 0.2} ${s * 0.75} 0 ${s * 0.05} ${s * 0.32} 0L${s * 0.5} ${s * 0.18}L${s * 0.68} 0C${s} ${s * 0.05} ${s * 1.2} ${s * 0.75} ${s * 0.5} ${s * 1.15}Z")`;
  layer.append(el);
  return el;
}

const turn = (i: number, at: number) =>
  `rotateZ(${(i % 2 ? 1 : -1) * at * 260 + i * 47}deg) rotateX(${at * 420}deg)`;

/** Petals fly from the button and drift down; an emptied inbox gets a whole shower and a seal. */
export async function celebrate(layer: HTMLElement, from: DOMRect, count: number): Promise<void> {
  const jackpot = count >= JACKPOT;
  const amount = jackpot ? 18 : Math.min(10 + count * 2, 22);
  const flights = Array.from({ length: amount }, (_, i) => {
    const spread = i / (amount - 1) - 0.5;
    const el = petal(layer, from.left + from.width / 2, from.top, 11 + (i % 3) * 4, PETALS[i % PETALS.length]);
    const x = spread * 240;
    const y = -90 - ((i * 37) % 80);
    return play(
      el,
      [
        { translate: "0 0", transform: turn(i, 0), opacity: 1 },
        { translate: `${x}px ${y}px`, transform: turn(i, 0.5), opacity: 1, offset: 0.35 },
        { translate: `${x * 1.25 + (i % 2 ? 26 : -26)}px ${y + 130}px`, transform: turn(i, 1), opacity: 0 },
      ],
      { duration: 1300, delay: (i % 5) * 30, easing: "ease-out" },
    );
  });
  if (jackpot) {
    for (let i = 0; i < 36; i++) {
      const el = petal(layer, ((i * 61) % 100) * 0.01 * window.innerWidth, -20, 13 + (i % 4) * 4, PETALS[i % PETALS.length]);
      const sway = i % 2 ? 50 : -50;
      flights.push(
        play(
          el,
          [
            { translate: "0 0", transform: turn(i, 0), opacity: 1 },
            { translate: `${sway}px ${window.innerHeight * 0.45}px`, transform: turn(i, 0.6), opacity: 1, offset: 0.5 },
            { translate: `${-sway}px ${window.innerHeight * 0.9}px`, transform: turn(i, 1.2), opacity: 0 },
          ],
          { duration: 1700, delay: (i * 53) % 600, easing: "ease-in-out" },
        ),
      );
    }
    flights.push(stamp(layer, { text: "済", color: "#16294a", font: '"Kaisei Decol", serif', size: 120, duration: 1500 }));
    // A paper disc under the ink, or the seal gets lost on the indigo cards.
    Object.assign((layer.lastElementChild as HTMLElement).style, {
      background: "#f8f1df",
      boxShadow: "0 0 0 5px #f8f1df, 0 0 0 7px #c29a45",
    });
  }
  await Promise.all(flights);
}
