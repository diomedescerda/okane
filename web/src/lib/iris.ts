import { prefersReducedMotion } from "./motion";

/**
 * The iris: a black screen with a round hole that closes on the old scene and
 * opens on the new one. It is drawn in big blocks, because a smooth circle
 * would give away that this is not a cartridge.
 */

const BLOCK_PX = 8;
const IRIS_MS = 400;
/** Never leave the app in the dark if nothing mounts to open the iris again. */
const RESCUE_MS = 2000;

let curtain: HTMLCanvasElement | null = null;
/** Counts openings and closings, so a newer one takes over the curtain. */
let turn = 0;

/** How many blocks are open to each side of the center, `dy` rows away from it. */
function irisHalfWidth(radius: number, dy: number): number {
  return Math.round(Math.sqrt(Math.max(0, radius * radius - dy * dy)));
}

function hangCurtain(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "iris";
  // Even numbers, so the center falls between two blocks.
  canvas.width = 2 * Math.ceil(window.innerWidth / BLOCK_PX / 2);
  canvas.height = 2 * Math.ceil(window.innerHeight / BLOCK_PX / 2);
  canvas.style.width = `${canvas.width * BLOCK_PX}px`;
  canvas.style.height = `${canvas.height * BLOCK_PX}px`;
  document.body.append(canvas);
  return canvas;
}

function drawIris(canvas: HTMLCanvasElement, radius: number): void {
  const context = canvas.getContext("2d")!;
  const { width, height } = canvas;
  context.fillStyle = "#0b0a0f";
  context.fillRect(0, 0, width, height);
  for (let y = 0; y < height; y++) {
    const half = irisHalfWidth(radius, y + 0.5 - height / 2);
    context.clearRect(width / 2 - half, y, half * 2, 1);
  }
}

/** Resolves to false when a newer opening or closing took over halfway. */
function playIris(opening: boolean): Promise<boolean> {
  const mine = ++turn;
  const canvas = (curtain ??= hangCurtain());
  const reach = Math.hypot(canvas.width, canvas.height) / 2 + 1;
  let elapsed = 0;
  let last: number | undefined;
  drawIris(canvas, opening ? 0 : reach);

  return new Promise((resolve) => {
    function frame(now: number) {
      if (mine !== turn) return resolve(false);
      // While the page is busy loading, the iris waits instead of skipping ahead.
      elapsed += Math.min(now - (last ?? now), 34);
      last = now;
      const progress = Math.min(1, elapsed / IRIS_MS);
      drawIris(canvas, reach * (opening ? progress : 1 - progress));
      if (progress === 1) resolve(true);
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

/** Opens on a new scene, from black. */
export async function irisOpen(): Promise<void> {
  if (prefersReducedMotion() || !(await playIris(true))) return;
  curtain?.remove();
  curtain = null;
}

/** Closes on the current scene. The one that mounts next calls irisOpen(). */
export async function irisClose(): Promise<void> {
  // A hidden tab draws no frames, and signing in or out must not wait for them.
  if (prefersReducedMotion() || document.hidden || !(await playIris(false))) return;
  const closed = turn;
  setTimeout(() => {
    if (closed === turn) void irisOpen();
  }, RESCUE_MS);
}
