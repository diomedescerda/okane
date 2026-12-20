/**
 * The okane seal: the kanji 金 (お金, "money") drawn on a pixel grid inside a
 * red hanko frame. Shared by the <Seal> component and the icon generator
 * (scripts/generate-pixel-icons.ts), so the logo and app icons are the same
 * bitmap.
 */

// 15×15. "#" = ink.
export const KANJI_KANE = [
  ".......#.......",
  "......###......",
  ".....##.##.....",
  "....##...##....",
  "..###.....###..",
  "##...........##",
  "...#########...",
  ".......#.......",
  ".......#.......",
  ".#############.",
  ".......#.......",
  "..##...#...##..",
  "...##..#..##...",
  ".......#.......",
  "###############",
];

export const SEAL_SIZE = 23;

export const SEAL_COLORS = {
  red: "#d82800",
  shade: "#8a1a00",
  light: "#ff6a3d",
  cream: "#f7f0de",
} as const;

export type SealColor = keyof typeof SEAL_COLORS;

/**
 * Seal pixels as [x, y, color] on a 23×23 grid: red field with notched
 * corners and a bevel, a cream frame, the glyph in cream with a dark drop
 * shadow.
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
  // Cream frame, 2 pixels in.
  for (let i = 2; i <= n - 3; i++) {
    grid[2][i] = "cream";
    grid[n - 3][i] = "cream";
    grid[i][2] = "cream";
    grid[i][n - 3] = "cream";
  }
  // Glyph at (4, 4) with a 1-pixel drop shadow.
  const ox = 4;
  const oy = 4;
  KANJI_KANE.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== "#") return;
      const sx = ox + x + 1;
      const sy = oy + y + 1;
      if (grid[sy]?.[sx] === "red") grid[sy][sx] = "shade";
    }),
  );
  KANJI_KANE.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === "#") grid[oy + y][ox + x] = "cream";
    }),
  );
  const out: Array<[number, number, SealColor]> = [];
  grid.forEach((row, y) => row.forEach((c, x) => c && out.push([x, y, c])));
  return out;
}
