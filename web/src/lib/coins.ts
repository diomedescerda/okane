import { prefersReducedMotion } from "./motion";

const FRAMES = 15;
const FRAME_MS = 40;
const MAX_COINS = 12;
/** What clearing the last pending alert pays out. */
export const JACKPOT = 10;

/** One coin's flight, frame by frame: up out of the button and part of the way back. */
function coinFlight(drift: number, height: number): Keyframe[] {
  return Array.from({ length: FRAMES }, (_, frame) => {
    const progress = frame / (FRAMES - 1);
    const arc = progress * 0.8; // A full arc would end back at the button.
    const rise = height * 4 * arc * (1 - arc);
    return {
      translate: `${Math.round(drift * progress)}px ${Math.round(-rise)}px`,
      opacity: 1,
      easing: "steps(1)",
    };
  });
}

/** Pops coins out of whatever was tapped, like a block hit from below. */
export function popCoins(from: Element | null, count = 1): void {
  if (!from || prefersReducedMotion()) return;
  const { left, top, width } = from.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "coins";
  layer.setAttribute("aria-hidden", "true");
  // Open dialogs cover every z-index; only another top-layer element goes above them.
  layer.popover = "manual";
  document.body.append(layer);
  layer.showPopover?.();

  const total = Math.min(count, MAX_COINS);
  const flights = Array.from({ length: total }, (_, i) => {
    const coin = document.createElement("span");
    coin.className = "coin";
    coin.style.left = `${left + width / 2}px`;
    coin.style.top = `${top}px`;
    layer.append(coin);
    // One coin goes straight up; more of them fan out, the middle ones highest.
    const spread = total === 1 ? 0 : (i / (total - 1)) * 2 - 1;
    const height = total === 1 ? 96 : 156 - 60 * Math.abs(spread);
    return coin.animate(coinFlight(130 * spread, height), {
      duration: FRAMES * FRAME_MS,
      delay: ((i * 7) % total) * FRAME_MS, // Out of order, so it does not look like a wave.
    }).finished;
  });
  void Promise.allSettled(flights).then(() => layer.remove());
}
