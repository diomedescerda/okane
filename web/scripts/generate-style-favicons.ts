// Writes each style's favicon from the vector crest, in that style's ink and
// paper. Needs rsvg-convert. Run: node scripts/generate-style-favicons.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = dirname(dirname(fileURLToPath(import.meta.url)));
const crest = readFileSync(join(web, "src/assets/brand/crest.svg"), "utf8");
const body = crest.slice(crest.indexOf(">") + 1, crest.lastIndexOf("</svg>"));

/** [tile, mark] per style; 16-bit has its own pixel favicon. */
const tiles: Record<string, [string, string]> = {
  sumi: ["#173f2a", "#f5f1ea"],
  ukiyo: ["#152a52", "#f1e6cf"],
  showa: ["#33211a", "#f0e2c0"],
  swiss: ["#111111", "#f4f4f2"],
  noir: ["#1b1813", "#e3c27c"],
};

for (const [style, [tile, mark]] of Object.entries(tiles)) {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100" rx="22" fill="${tile}"/>` +
    `<g transform="translate(9 9) scale(.82)">${body.replaceAll("#000", mark).replace("<path", `<path fill="${mark}"`)}</g></svg>`;
  const file = join(web, "src/styles", style, "favicon.png");
  execFileSync("rsvg-convert", ["-w", "64", "-h", "64", "-o", file], { input: svg });
  console.log(`wrote src/styles/${style}/favicon.png`);
}
