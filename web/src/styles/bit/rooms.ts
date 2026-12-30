import { screenClip, type Ghost, type Step } from "../../lib/motion";

/** Constant speed on purpose: that is how consoles scrolled from room to room. */
const ROOM_SCROLL_MS = 240;

/**
 * Scrolls from one page to the next like the rooms of a top-down adventure:
 * the old page leaves on one side while the new one comes in from the other.
 */
export function scrollRooms(page: HTMLElement, leaving: Ghost | null, { x, y }: Step): void {
  const { innerWidth, innerHeight } = window;
  const away = (rooms: number) => `${rooms * x * innerWidth}px ${rooms * y * innerHeight}px`;

  function scroll(room: HTMLElement, from: string, to: string, fill: FillMode) {
    // Only the screen in view travels; otherwise the rest of one page would slide over the other.
    const screen = screenClip(room);
    room.animate({ clipPath: [screen, screen] }, { duration: ROOM_SCROLL_MS, fill });
    room.animate({ translate: [from, to] }, { duration: ROOM_SCROLL_MS, fill });
  }

  scroll(page, away(1), "0px 0px", "none");
  if (leaving) scroll(leaving("ghost-room"), "0px 0px", away(-1), "forwards");
}
