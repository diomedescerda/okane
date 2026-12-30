import type { StyleMotion } from "./types";

/** Building blocks for a style's motion. Nothing here knows which style is active. */

/** Plays an animation and resolves when it ends, also when it gets cancelled. */
export async function play(
  el: Element,
  frames: Keyframe[] | PropertyIndexedKeyframes,
  options: KeyframeAnimationOptions,
): Promise<void> {
  await el.animate(frames, options).finished.catch(() => {});
}

function add(layer: HTMLElement, text: string, style: Partial<CSSStyleDeclaration>): HTMLElement {
  const el = document.createElement("span");
  el.textContent = text;
  Object.assign(el.style, { position: "absolute", ...style });
  layer.append(el);
  return el;
}

/** A round seal stamped onto the middle of the screen. */
export function stamp(
  layer: HTMLElement,
  { text, color, font = "sans-serif", size = 110, duration = 1200 }: {
    text: string;
    color: string;
    font?: string;
    size?: number;
    duration?: number;
  },
): Promise<void> {
  const el = add(layer, text, {
    left: "50%",
    top: "38%",
    width: `${size}px`,
    height: `${size}px`,
    margin: `${-size / 2}px`,
    display: "grid",
    placeItems: "center",
    font: `${size * 0.55}px/1 ${font}`,
    color,
    border: `${size * 0.045}px solid`,
    borderRadius: "50%",
    rotate: "-12deg",
    opacity: "0",
  });
  return play(
    el,
    [{ scale: 2.8, opacity: 0 }, { scale: 1, opacity: 1, offset: 0.22 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }],
    { duration },
  );
}

/** A band of light that crosses the screen. */
export function shine(
  layer: HTMLElement,
  { color, duration = 1200 }: { color: string; duration?: number },
): Promise<void> {
  const el = add(layer, "", {
    inset: "0 auto 0 0",
    width: "45%",
    background: `linear-gradient(100deg, transparent, ${color}, transparent)`,
    translate: "-100% 0",
  });
  return play(el, { translate: ["-100% 0", "320% 0"] }, { duration, easing: "ease-in-out" });
}

/** Small glyphs thrown up from the tapped button, fanning out as they fall. */
export async function particles(
  layer: HTMLElement,
  from: DOMRect,
  { glyph, color, amount = 14, size = 22, height = 200, duration = 900 }: {
    glyph: string;
    color: string;
    amount?: number;
    size?: number;
    height?: number;
    duration?: number;
  },
): Promise<void> {
  await Promise.all(
    Array.from({ length: amount }, (_, i) => {
      const x = amount === 1 ? 0 : i / (amount - 1) - 0.5;
      const el = add(layer, glyph, {
        left: `${from.left + from.width / 2 - size / 2}px`,
        top: `${from.top}px`,
        font: `${size}px/1 sans-serif`,
        color,
        opacity: "0",
      });
      return play(
        el,
        [
          { translate: "0 0", opacity: 1 },
          { translate: `${x * 180}px ${-height + Math.abs(x) * 0.6 * height}px`, opacity: 1, offset: 0.6 },
          { translate: `${x * 300}px ${-height * 0.4}px`, opacity: 0 },
        ],
        { duration, delay: i * 22, easing: "ease-out" },
      );
    }),
  );
}

/**
 * A scene change made of one covering sheet: `hidden` → `covering` when it
 * closes, and back when it opens. For example
 * `sheetScene({ background: "#fff", hidden: { opacity: 0 }, covering: { opacity: 1 }, duration: 400 })`.
 */
export function sheetScene({ background, hidden, covering, duration, easing = "ease" }: {
  background: string;
  hidden: Keyframe;
  covering: Keyframe;
  duration: number;
  easing?: string;
}): Pick<StyleMotion, "closeScene" | "openScene"> {
  const cover = (layer: HTMLElement, from: Keyframe, to: Keyframe) => {
    layer.style.background = background;
    return play(layer, [from, to], { duration, easing, fill: "both" });
  };
  return {
    closeScene: (layer) => cover(layer, hidden, covering),
    openScene: (layer) => cover(layer, covering, hidden),
  };
}

/** A logo made from an alpha mask, tinted with the text color. */
export function brushMark(src: string) {
  const mask = `url("${src}") center / contain no-repeat`;
  return function BrushMark({ className = "" }: { className?: string }) {
    return (
      <span
        aria-hidden="true"
        className={`brush-mark ${className}`}
        style={{ mask, WebkitMask: mask }}
      />
    );
  };
}
