import { play, particles } from "../effects";
import { JACKPOT } from "../jackpot";
import type { StyleMotion } from "../types";

const INK = "#0d0d0d";
const COBALT = "#1d3fd0";
const WIPE = "cubic-bezier(0.7, 0, 0.2, 1)";

/**
 * A clip wipe led by a black rule. The old page stays on screen and is cut away
 * by the same edge that reveals the new one, so the two never overlap.
 */
export const wipePage: NonNullable<StyleMotion["changePage"]> = (page, leaving, step) => {
  const vertical = step.x === 0 && step.y !== 0;
  const forward = (vertical ? step.y : step.x) >= 0;
  const timing: KeyframeAnimationOptions = { duration: 360, easing: WIPE };
  const old = leaving?.("ghost-swiss");

  // Insets of `el` that show its on-screen part, with the wipe edge `shown` of the way across.
  const clip = (el: HTMLElement, shown: number, part: "new" | "old") => {
    const { top } = el.getBoundingClientRect();
    const head = -top;
    const foot = window.innerHeight - top;
    if (vertical) {
      const edge = forward ? foot + (head - foot) * shown : head + (foot - head) * shown;
      const above = part === "new" ? forward : !forward;
      return above
        ? `inset(${edge}px 0 calc(100% - ${foot}px) 0)`
        : `inset(${head}px 0 calc(100% - ${edge}px) 0)`;
    }
    const cut = `${(part === "new" ? 1 - shown : shown) * 100}%`;
    const fromRight = part === "new" ? forward : !forward;
    const [right, left] = fromRight ? ["0", cut] : [cut, "0"];
    return `inset(${head}px ${right} calc(100% - ${foot}px) ${left})`;
  };

  void play(page, { clipPath: [clip(page, 0, "new"), clip(page, 1, "new")] }, timing);
  if (old) void play(old, { clipPath: [clip(old, 0, "old"), clip(old, 1, "old")] }, { ...timing, fill: "forwards" });

  const box = page.getBoundingClientRect();
  const top = Math.max(box.top, 0);
  const rule = document.createElement("div");
  rule.setAttribute("aria-hidden", "true");
  Object.assign(rule.style, {
    position: "fixed",
    zIndex: "15",
    pointerEvents: "none",
    background: INK,
    left: `${box.left}px`,
    top: `${top}px`,
    width: vertical ? `${box.width}px` : "6px",
    height: vertical ? "6px" : `${window.innerHeight - top}px`,
  });
  document.body.append(rule);
  const travel = vertical ? window.innerHeight - top : box.width - 6;
  const [from, to] = forward ? [travel, 0] : [0, travel];
  const at = (px: number) => (vertical ? `0 ${px}px` : `${px}px 0`);
  void play(rule, { translate: [at(from), at(to)] }, timing).then(() => rule.remove());
};

/** Six grid columns that drop in one after another, one of them cobalt. */
function columns(layer: HTMLElement, closing: boolean): Promise<unknown> {
  return Promise.all(
    Array.from({ length: 6 }, (_, i) => {
      const column = document.createElement("span");
      Object.assign(column.style, {
        position: "absolute",
        top: "0",
        bottom: "0",
        left: `${(i * 100) / 6}%`,
        width: "calc(100% / 6 + 1px)",
        background: i === 4 ? COBALT : INK,
      });
      layer.append(column);
      const hidden = { clipPath: closing ? "inset(0 0 100% 0)" : "inset(100% 0 0 0)" };
      const full = { clipPath: "inset(0 0 0 0)" };
      return play(column, closing ? [hidden, full] : [full, hidden], {
        duration: 300,
        delay: i * 36,
        easing: WIPE,
        fill: "both",
      });
    }),
  );
}

export const closeColumns: StyleMotion["closeScene"] = (layer) => columns(layer, true);
export const openColumns: StyleMotion["openScene"] = (layer) => columns(layer, false);

/** A cobalt square lands and a check is drawn in it. */
export const stampCheck: StyleMotion["celebrate"] = async (layer, from, count) => {
  const done: Promise<unknown>[] = [];
  const jackpot = count >= JACKPOT;

  if (jackpot) {
    const rule = document.createElement("span");
    Object.assign(rule.style, {
      position: "absolute",
      left: "0",
      right: "0",
      top: "calc(38% - 8px)",
      height: "16px",
      background: INK,
    });
    layer.append(rule);
    done.push(
      play(
        rule,
        [
          { clipPath: "inset(0 100% 0 0)" },
          { clipPath: "inset(0 0 0 0)", offset: 0.25 },
          { clipPath: "inset(0 0 0 0)", offset: 0.75 },
          { clipPath: "inset(0 0 0 100%)" },
        ],
        { duration: 1200, easing: WIPE },
      ),
    );
  }

  const size = jackpot ? 164 : 120;
  const block = document.createElement("div");
  Object.assign(block.style, {
    position: "absolute",
    left: "50%",
    top: "38%",
    width: `${size}px`,
    height: `${size}px`,
    margin: `${-size / 2}px`,
    background: COBALT,
    color: "#fff",
  });
  const label = count > 1 && !jackpot ? `+${count}` : "";
  block.innerHTML = `<svg viewBox="0 0 100 100" width="100%" height="100%" fill="none" stroke="#fff" stroke-width="11"><path d="M22 ${label ? 42 : 52}l18 18 38-40" pathLength="1" stroke-dasharray="1"/></svg>`;
  if (label) {
    const text = document.createElement("span");
    text.textContent = label;
    Object.assign(text.style, {
      position: "absolute",
      left: "12px",
      bottom: "8px",
      font: '900 26px/1 "Archivo Variable", sans-serif',
      fontStretch: "125%",
    });
    block.append(text);
  }
  layer.append(block);
  done.push(
    play(block.querySelector("path")!, { strokeDashoffset: [1, 0] }, {
      duration: 260,
      delay: 130,
      easing: "ease-out",
      fill: "backwards",
    }),
    play(
      block,
      [
        { scale: 1.5, opacity: 0, clipPath: "inset(0 0 0 0)" },
        { scale: 1, opacity: 1, clipPath: "inset(0 0 0 0)", offset: 0.14, easing: "linear" },
        { scale: 1, opacity: 1, clipPath: "inset(0 0 0 0)", offset: 0.8, easing: WIPE },
        { scale: 1, opacity: 1, clipPath: "inset(0 0 0 100%)" },
      ],
      { duration: 1100, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
    ),
  );
  if (count > 1) {
    done.push(particles(layer, from, { glyph: "■", color: COBALT, amount: Math.min(count, 12), size: 16, height: 160 }));
  }
  await Promise.all(done);
};
