/**
 * The okane crest on a pixel grid: the carpenter's square ┐ (kane) with お
 * ("o-kane") inside a ring, on a red field. Shared by the <Seal> component and
 * the icon generator (scripts/generate-pixel-icons.ts), so the logo and app
 * icons are the same bitmap. The other styles use assets/brand/crest.svg.
 */

// ┐ and お, 15×15. "#" = ink.
export const KANE_O = [
  "###############",
  "###############",
  ".............##",
  "...##........##",
  "...##...##...##",
  "#######..##..##",
  "#######......##",
  "...##........##",
  "...#####.....##",
  ".#########...##",
  "###.#...##...##",
  "##..#...##...##",
  "###.#..###...##",
  ".###..###....##",
  ".............##",
];

export const SEAL_SIZE = 33;

export const SEAL_COLORS = {
  red: "#f4121e",
  shade: "#9e0010",
  light: "#ff6b72",
  cream: "#f7f0de",
} as const;

export type SealColor = keyof typeof SEAL_COLORS;

/**
 * Seal pixels as [x, y, color] on a 33×33 grid: red field with notched
 * corners and a bevel, the crest in cream with a dark drop shadow.
 */
export function sealPixels(): Array<[number, number, SealColor]> {
  const n = SEAL_SIZE;
  const grid: (SealColor | null)[][] = Array.from({ length: n }, () => Array(n).fill("red"));
  // Notched corners (the pixel-art "rounded" square).
  for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - 1], [n - 1, n - 1]]) grid[y][x] = null;
  // Bevel: light top/left edge, shade bottom/right edge.
  for (let i = 1; i < n - 1; i++) {
    grid[0][i] = "light";
    grid[i][0] = "light";
    grid[n - 1][i] = "shade";
    grid[i][n - 1] = "shade";
  }
  // The ring of the crest.
  const mid = (n - 1) / 2;
  const ink: Array<[number, number]> = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const r = Math.hypot(x - mid, y - mid);
      if (r > 12.4 && r <= 14.5) ink.push([x, y]);
    }
  }
  // Glyph, centered in the ring.
  const o = mid - (KANE_O.length - 1) / 2;
  KANE_O.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === "#") ink.push([o + x, o + y]);
    }),
  );
  // 1-pixel drop shadow, then the cream ink over it.
  for (const [x, y] of ink) if (grid[y + 1]?.[x + 1] === "red") grid[y + 1][x + 1] = "shade";
  for (const [x, y] of ink) grid[y][x] = "cream";
  const out: Array<[number, number, SealColor]> = [];
  grid.forEach((row, y) => row.forEach((c, x) => c && out.push([x, y, c])));
  return out;
}
