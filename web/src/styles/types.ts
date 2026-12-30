import type { ComponentType, ReactNode } from "react";

import type { IconName } from "../components/NavIcon";
import type { Ghost, Step } from "../lib/motion";
import type { StyleMeta } from "./ids";

export type CardKind = "credit" | "debit" | "wallet" | "loan" | "investment" | "other";

/**
 * The motion that needs JavaScript. The rest is CSS: see the --anim-* tokens in
 * index.css. None of these run when the user prefers reduced motion.
 */
export interface StyleMotion {
  /**
   * Going to another page. `page` is in place but not painted yet; `leaving`
   * puts the old one back on screen (see captureGhost). Without this, the old
   * page just goes and the new one enters with --anim-page.
   */
  changePage?(page: HTMLElement, leaving: Ghost | null, step: Step): void;
  /**
   * Signing in or out, and changing style. `layer` is an empty, transparent
   * box over the whole screen: closeScene covers the screen with it, and
   * openScene starts covered and uncovers the new scene. openScene must cover
   * the screen before it returns its promise. Stop when `signal` aborts.
   */
  closeScene(layer: HTMLElement, signal: AbortSignal): Promise<unknown>;
  openScene(layer: HTMLElement, signal: AbortSignal): Promise<unknown>;
  /**
   * Something was saved or confirmed. `layer` covers the screen, above open
   * dialogs, and goes away when the promise settles. `from` is where the
   * tapped button was; `count` is how many items, or JACKPOT when the inbox
   * is now empty.
   */
  celebrate(layer: HTMLElement, from: DOMRect, count: number): Promise<unknown>;
  /** How amounts count up to a new value. Defaults to 12 steps of 40 ms at constant speed. */
  tally?: { frames: number; frameMs: number; ease?: (progress: number) => number };
}

export interface StyleDef {
  meta: StyleMeta;
  /** An image URL. */
  favicon: string;
  /** Imports the font CSS. Only called once the style is picked. */
  loadFonts?: () => Promise<unknown>;
  /** The logo mark. It takes its size, and a tinted one its color, from className. */
  Mark: ComponentType<{ className?: string }>;
  motion: StyleMotion;
  /** 24×24 SVG contents that replace the shared icons. */
  icons?: Partial<Record<IconName, ReactNode>>;
  /** The drawing in the middle of a bank card: chip, phone, coin… */
  CardArt?: ComponentType<{ kind: CardKind }>;
  /**
   * The base color of a bank card, as #rrggbb. `brand` is the bank's own color,
   * if it has one. The highlight, shade and ink are worked out from the result.
   */
  cardColor?: (brand: string | null, kind: CardKind) => string;
}
