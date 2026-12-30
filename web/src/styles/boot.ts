import { meta as bit } from "./bit/meta.ts";
import { DEFAULT_STYLE, STYLE_STORAGE_KEY, type StyleId, type StyleMeta } from "./ids.ts";
import { meta as noir } from "./noir/meta.ts";
import { meta as showa } from "./showa/meta.ts";
import { meta as sumi } from "./sumi/meta.ts";
import { meta as swiss } from "./swiss/meta.ts";
import { meta as ukiyo } from "./ukiyo/meta.ts";

/** Every style, in the order the picker shows them. */
export const STYLE_METAS: readonly StyleMeta[] = [bit, sumi, ukiyo, showa, swiss, noir];

/** The style for a stored value; the default when it is missing or unknown. */
export function resolveStyle(stored: string | null | undefined): StyleId {
  return STYLE_METAS.find((meta) => meta.id === stored)?.id ?? DEFAULT_STYLE;
}

/**
 * The inline script in index.html (added by vite.config.ts). It puts the saved
 * style on <html> before the first paint, so no other style flashes by.
 */
export function bootScript(): string {
  const known = STYLE_METAS.map(({ id, scheme, themeColor }) => [id, scheme, themeColor]);
  return `(function (known) {
  var stored;
  try { stored = localStorage.getItem(${JSON.stringify(STYLE_STORAGE_KEY)}); } catch (e) {}
  var style = known.find(function (k) { return k[0] === stored; }) || known.find(function (k) { return k[0] === ${JSON.stringify(DEFAULT_STYLE)}; });
  var root = document.documentElement;
  root.dataset.style = style[0];
  root.style.colorScheme = style[1];
  document.querySelector('meta[name="theme-color"]').content = style[2];
})(${JSON.stringify(known)});`;
}
