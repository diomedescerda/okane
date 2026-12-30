import { JACKPOT } from "../jackpot";
import { particles, play, shine } from "../effects";
import type { StyleMotion } from "../types";

const EASE = "cubic-bezier(0.65, 0, 0.25, 1)";

/** The old page dissolves while the new one comes up through it. */
export function crossfade(page: HTMLElement, leaving: Parameters<NonNullable<StyleMotion["changePage"]>>[1]): void {
  const old = leaving?.("ghost-noir");
  if (old) void play(old, { opacity: [1, 0] }, { duration: 420, easing: "ease-out", fill: "forwards" });
  void play(page, [{ opacity: 0 }, { opacity: 0, offset: 0.2 }, { opacity: 1 }], {
    duration: 750,
    easing: "ease-in-out",
  });
}

function box(parent: HTMLElement, className: string, style: Partial<CSSStyleDeclaration>): HTMLElement {
  const el = document.createElement("span");
  el.className = className;
  Object.assign(el.style, { position: "absolute", ...style });
  parent.append(el);
  return el;
}

/** The gilt logo in the middle of the screen. */
function emblem(layer: HTMLElement, mark: string, size: number): HTMLElement {
  const mask = `url("${mark}") center / contain no-repeat`;
  const el = box(layer, "", {
    left: "50%",
    top: "42%",
    width: `${size}px`,
    height: `${size}px`,
    margin: `${-size / 2}px`,
    background: "linear-gradient(140deg, #f1dfae, #c9a96a 45%, #94784a 70%, #e3cc94)",
  });
  el.style.mask = mask;
  el.style.setProperty("-webkit-mask", mask);
  return el;
}

/** Two halves of a black velvet curtain with a gold hem. */
export function curtainScenes(mark: string): Pick<StyleMotion, "closeScene" | "openScene"> {
  function draw(layer: HTMLElement, closing: boolean): Promise<unknown> {
    const options: KeyframeAnimationOptions = { duration: 500, easing: EASE, fill: "both" };
    const halves = (["left", "right"] as const).map((side) => {
      const half = box(layer, "", {
        top: "0",
        bottom: "0",
        [side]: "0",
        width: "50.5%",
        background:
          "repeating-linear-gradient(90deg, #0b0b0c 0 34px, #111113 62px, #0b0b0c 90px)",
        [side === "left" ? "borderRight" : "borderLeft"]: "1px solid rgb(201 169 106 / 0.55)",
      });
      const apart = { translate: `${side === "left" ? -101 : 101}% 0` };
      const shut = { translate: "0 0" };
      return play(half, closing ? [apart, shut] : [shut, apart], options);
    });
    const logo = play(
      emblem(layer, mark, 120),
      closing
        ? [{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }]
        : [{ opacity: 1 }, { opacity: 0, offset: 0.25 }, { opacity: 0 }],
      options,
    );
    return Promise.all([...halves, logo]);
  }
  return {
    closeScene: (layer) => draw(layer, true),
    openScene: (layer) => draw(layer, false),
  };
}

/** A shimmer of gold leaf; clearing the inbox also raises the seal. */
export function gild(mark: string): StyleMotion["celebrate"] {
  return (layer, from, count) => {
    const all = count >= JACKPOT;
    const effects = [
      shine(layer, { color: "rgb(241 223 174 / 0.28)", duration: 1100 }),
      particles(layer, from, {
        glyph: "\u2726",
        color: "#e8d09a",
        amount: all ? 22 : Math.min(4 + count * 2, 16),
        size: 11,
        height: all ? 240 : 130,
        duration: 1200,
      }),
    ];
    if (all) {
      const ring = box(layer, "", {
        left: "50%",
        top: "42%",
        width: "190px",
        height: "190px",
        margin: "-95px",
        border: "1px solid #d9bd80",
        borderRadius: "50%",
        background: "rgb(11 11 12 / 0.92)",
        boxShadow: "0 0 0 6px rgb(11 11 12 / 0.92), 0 0 0 7px rgb(201 169 106 / 0.4)",
      });
      const shown = [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }];
      effects.push(
        play(ring, shown.map((f, i) => ({ ...f, scale: i === 0 ? 0.85 : 1 })), { duration: 1500, easing: "ease" }),
        play(emblem(layer, mark, 118), shown, { duration: 1500, easing: "ease" }),
      );
    }
    return Promise.all(effects);
  };
}
