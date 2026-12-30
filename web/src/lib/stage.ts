import { activateStyle, currentStyle, loadStyleFonts } from "../styles";
import type { StyleId } from "../styles/ids";
import { prefersReducedMotion, type Ghost, type Step } from "./motion";

export { JACKPOT } from "../styles/jackpot";

/**
 * Where the app asks for motion. Each style decides what it looks like (see
 * StyleMotion); this file owns when it runs, the layers it draws on, and
 * reduced motion.
 */

/** Never leave the app covered if nothing mounts to open the scene again. */
const RESCUE_MS = 2000;
/** How long a style change waits for the new fonts before showing the fallback ones. */
const FONT_WAIT_MS = 800;

export function changePage(page: HTMLElement, leaving: Ghost | null, step: Step): void {
  const { motion } = currentStyle();
  if (!motion.changePage || prefersReducedMotion()) return;
  // The style's own transition replaces the plain --anim-page entrance.
  for (const animation of page.getAnimations()) {
    if (animation instanceof CSSAnimation) animation.cancel();
  }
  motion.changePage(page, leaving, step);
}

let curtain: HTMLElement | null = null;
/** Aborts when a newer opening or closing takes over the curtain. */
let playing = new AbortController();

/** Resolves to false when a newer opening or closing took over halfway. */
async function playScene(part: "openScene" | "closeScene"): Promise<boolean> {
  playing.abort();
  const { signal } = (playing = new AbortController());
  const layer = document.createElement("div");
  layer.className = "scene-layer";
  layer.setAttribute("aria-hidden", "true");
  document.body.append(layer);
  const takenOver = new Promise((resolve) => signal.addEventListener("abort", resolve));
  try {
    const played = currentStyle().motion[part](layer, signal);
    // The new layer covers the screen by now, so the old one can go.
    curtain?.remove();
    curtain = layer;
    await Promise.race([played, takenOver]);
  } catch (error) {
    // A broken effect must not keep anyone from signing in or out.
    console.error("The scene transition failed", error);
    curtain?.remove();
    curtain = layer;
  }
  return !signal.aborted;
}

/** Opens on a new scene. */
export async function openScene(): Promise<void> {
  if (!prefersReducedMotion() && !(await playScene("openScene"))) return;
  curtain?.remove();
  curtain = null;
}

/** Closes on the current scene. The one that mounts next calls openScene(). */
export async function closeScene(): Promise<void> {
  // A hidden tab draws no frames, and signing in or out must not wait for them.
  if (prefersReducedMotion() || document.hidden || !(await playScene("closeScene"))) return;
  const { signal } = playing;
  setTimeout(() => {
    if (!signal.aborted) void openScene();
  }, RESCUE_MS);
}

/** Marks a success at whatever was tapped. */
export function celebrate(from: Element | null, count = 1): void {
  if (!from || prefersReducedMotion()) return;
  const layer = document.createElement("div");
  layer.className = "fx-layer";
  layer.setAttribute("aria-hidden", "true");
  // Open dialogs cover every z-index; only another top-layer element goes above them.
  layer.popover = "manual";
  document.body.append(layer);
  layer.showPopover?.();
  void currentStyle()
    .motion.celebrate(layer, from.getBoundingClientRect(), count)
    .catch(() => {})
    .then(() => layer.remove());
}

let wanted: StyleId | null = null;

/** Changes the style behind the curtain: the old style closes the scene and the new one opens it. */
export async function switchStyle(id: StyleId): Promise<void> {
  if (id === (wanted ?? currentStyle().meta.id)) return;
  wanted = id;
  const fonts = loadStyleFonts(id);
  await closeScene();
  await Promise.race([fonts, new Promise((resolve) => setTimeout(resolve, FONT_WAIT_MS))]);
  if (wanted !== id) return; // Another one was picked in the meantime.
  wanted = null;
  activateStyle(id);
  await openScene();
}
