/** Shared pieces of the game-style motion. Most of the looks live in index.css. */

export function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The app's rooms in sidebar order. On phones the inbox sits in the header instead. */
const ROOMS: readonly string[] = ["/", "/inbox", "/transactions", "/accounts", "/banks", "/rules"];

export interface Step {
  x: number;
  y: number;
}

/**
 * Which side the next page comes from: x 1 = right, y 1 = below. It follows the
 * menu: up and down the sidebar when `wide`; along the bottom bar on phones,
 * where the inbox is upstairs, in the header.
 */
export function roomStep(from: string, to: string, wide: boolean): Step {
  const delta = Math.sign(ROOMS.indexOf(to) - ROOMS.indexOf(from));
  if (wide) return { x: 0, y: delta };
  if (to === "/inbox") return { x: 0, y: -1 };
  if (from === "/inbox") return { x: 0, y: 1 };
  return { x: delta, y: 0 };
}

/** Puts a removed node back on screen, and takes it away when its exit animation ends. */
export type Ghost = (className: string) => HTMLElement;

/**
 * React takes a page or dialog off the screen the moment it closes, so exits
 * play on the node it has just let go of. The ghost is only a picture: nothing
 * in it can be tapped, focused or submitted again.
 *
 * Call this while the node is still in the document, to remember where it was.
 */
export function captureGhost(node: HTMLElement): Ghost {
  // The layout position, because a quick second tap can catch a page still scrolling in.
  const left = node.offsetLeft - window.scrollX;
  const top = node.offsetTop - window.scrollY;
  const { width, height } = node.getBoundingClientRect();
  // Leaving the document resets the scroll position of everything inside.
  const scrolled = [...node.querySelectorAll('[class*="overflow-"]')]
    .filter((el) => el.scrollLeft !== 0 || el.scrollTop !== 0)
    .map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));

  return (className) => {
    // One at a time: a newer exit replaces the one still playing.
    document.querySelector(`.ghost.${className}`)?.remove();
    const ghost = document.createElement("div");
    ghost.className = `ghost ${className}`;
    ghost.inert = true;
    ghost.setAttribute("aria-hidden", "true");
    Object.assign(ghost.style, {
      left: `${left}px`,
      top: `${top}px`,
      width: `${width}px`,
      height: `${height}px`,
    });
    ghost.append(node);
    document.body.append(ghost);
    for (const { el, ...position } of scrolled) el.scrollTo(position);
    // That page may still be scrolling in; it leaves from its resting place.
    for (const animation of node.getAnimations()) {
      if (!(animation instanceof CSSAnimation)) animation.cancel();
    }
    queueMicrotask(() => {
      const exits = ghost.getAnimations({ subtree: true }).map((animation) => animation.finished);
      void Promise.allSettled(exits).then(() => ghost.remove());
    });
    return ghost;
  };
}

/** Constant speed on purpose: that is how consoles scrolled from room to room. */
const ROOM_SCROLL_MS = 240;

/**
 * Scrolls from one page to the next like the rooms of a top-down adventure:
 * the old page leaves on one side while the new one comes in from the other.
 */
export function scrollRooms(page: HTMLElement, leaving: Ghost | null, { x, y }: Step): void {
  if (prefersReducedMotion()) return;
  const { innerWidth, innerHeight } = window;
  const away = (rooms: number) => `${rooms * x * innerWidth}px ${rooms * y * innerHeight}px`;

  function scroll(room: HTMLElement, from: string, to: string, fill: FillMode) {
    // A page can be many screens tall. Only the screen in view travels;
    // otherwise the rest of one page would slide over the other.
    const { top } = room.getBoundingClientRect();
    const screen = `inset(${-top}px -100vw calc(100% - ${innerHeight - top}px))`;
    // Opacity stays at 1 so the page's own fade-in does not show through.
    room.animate({ clipPath: [screen, screen], opacity: [1, 1] }, { duration: ROOM_SCROLL_MS, fill });
    room.animate({ translate: [from, to] }, { duration: ROOM_SCROLL_MS, fill });
  }

  scroll(page, away(1), "0px 0px", "none");
  if (leaving) scroll(leaving("ghost-room"), "0px 0px", away(-1), "forwards");
}

/** The numbers a score shows on its way to a new value. The last one is exact. */
export function tallySteps(from: number, to: number, frames: number): number[] {
  return Array.from({ length: frames }, (_, i) =>
    i === frames - 1 ? to : Math.round(from + ((to - from) * (i + 1)) / frames),
  );
}

/** Whether a row is on its way out: from the tap until the refreshed list drops it. */
export function isBeingDeleted(
  mutation: { variables: string | undefined; isError: boolean },
  id: string,
): boolean {
  return mutation.variables === id && !mutation.isError;
}
