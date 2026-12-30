/**
 * The iris: a black screen with a round hole that closes on the old scene and
 * opens on the new one. It is drawn in big blocks, because a smooth circle
 * would give away that this is not a cartridge.
 */

const BLOCK_PX = 8;
const IRIS_MS = 400;

/** How many blocks are open to each side of the center, `dy` rows away from it. */
function irisHalfWidth(radius: number, dy: number): number {
  return Math.round(Math.sqrt(Math.max(0, radius * radius - dy * dy)));
}

function hangCurtain(layer: HTMLElement): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "iris";
  // Even numbers, so the center falls between two blocks.
  canvas.width = 2 * Math.ceil(window.innerWidth / BLOCK_PX / 2);
  canvas.height = 2 * Math.ceil(window.innerHeight / BLOCK_PX / 2);
  canvas.style.width = `${canvas.width * BLOCK_PX}px`;
  canvas.style.height = `${canvas.height * BLOCK_PX}px`;
  layer.append(canvas);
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

function playIris(layer: HTMLElement, signal: AbortSignal, opening: boolean): Promise<void> {
  const canvas = hangCurtain(layer);
  const reach = Math.hypot(canvas.width, canvas.height) / 2 + 1;
  let elapsed = 0;
  let last: number | undefined;
  drawIris(canvas, opening ? 0 : reach);

  return new Promise((resolve) => {
    function frame(now: number) {
      if (signal.aborted) return resolve();
      // While the page is busy loading, the iris waits instead of skipping ahead.
      elapsed += Math.min(now - (last ?? now), 34);
      last = now;
      const progress = Math.min(1, elapsed / IRIS_MS);
      drawIris(canvas, reach * (opening ? progress : 1 - progress));
      if (progress === 1) resolve();
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  });
}

export const openIris = (layer: HTMLElement, signal: AbortSignal) => playIris(layer, signal, true);
export const closeIris = (layer: HTMLElement, signal: AbortSignal) => playIris(layer, signal, false);
