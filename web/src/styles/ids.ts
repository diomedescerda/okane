/** Plain facts about the styles. No imports, so Node (tests, Vite config) can read it too. */

export type StyleId = "bit" | "sumi" | "ukiyo" | "showa" | "swiss" | "noir";

export interface StyleMeta {
  id: StyleId;
  name: string;
  /** Its Japanese name, when it has one. */
  subtitle?: string;
  scheme: "dark" | "light";
  /** Browser and system bars: the color of the header. */
  themeColor: string;
}

export const STYLE_STORAGE_KEY = "okane.style";
export const DEFAULT_STYLE: StyleId = "bit";
