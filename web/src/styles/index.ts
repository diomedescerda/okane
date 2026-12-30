import { useSyncExternalStore } from "react";

import { bit } from "./bit";
import { resolveStyle } from "./boot";
import { STYLE_STORAGE_KEY, type StyleId } from "./ids";
import { noir } from "./noir";
import { showa } from "./showa";
import { sumi } from "./sumi";
import { swiss } from "./swiss";
import type { StyleDef } from "./types";
import { ukiyo } from "./ukiyo";

export const STYLES: Record<StyleId, StyleDef> = { bit, sumi, ukiyo, showa, swiss, noir };

const listeners = new Set<() => void>();
let current = STYLES[resolveStyle(readStoredStyle())];

function readStoredStyle(): string | null {
  try {
    return window.localStorage.getItem(STYLE_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** The active style, for code outside React. */
export function currentStyle(): StyleDef {
  return current;
}

/** The active style. Lives outside React because the motion code needs it too. */
export function useStyle(): StyleDef {
  return useSyncExternalStore(subscribe, currentStyle);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Font CSS failing to load (offline, say) only means the fallback fonts show. */
export async function loadStyleFonts(id: StyleId): Promise<void> {
  await STYLES[id].loadFonts?.().catch(() => {});
}

/** Puts a style on the page and remembers it. switchStyle() in lib/stage.ts does it with a transition. */
export function activateStyle(id: StyleId): void {
  try {
    window.localStorage.setItem(STYLE_STORAGE_KEY, id);
  } catch {
    // Ignore storage write errors in private browsing modes.
  }
  current = STYLES[id];
  paintStyle();
  for (const listener of listeners) listener();
}

function paintStyle(): void {
  const { meta, favicon } = current;
  const root = document.documentElement;
  root.dataset.style = meta.id;
  root.style.colorScheme = meta.scheme;
  document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = meta.themeColor;
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')!;
  if (icon.getAttribute("href") !== favicon) {
    icon.removeAttribute("type"); // It can be a PNG or an SVG.
    icon.href = favicon;
  }
}

/** Finishes what the inline script in index.html began. Runs once, at startup. */
export function startStyle(): void {
  paintStyle();
  void loadStyleFonts(current.meta.id);
}
