// Writes the browser-tab icon, the same in every style: the white crest on a
// black tile. Needs rsvg-convert. Run: node scripts/generate-favicon.ts
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = dirname(dirname(fileURLToPath(import.meta.url)));
const crest = readFileSync(join(web, "src/assets/brand/crest.svg"), "utf8");
const body = crest
  .slice(crest.indexOf(">") + 1, crest.lastIndexOf("</svg>"))
  .replaceAll("#000", "#f4f4f2")
  .replace("<path", '<path fill="#f4f4f2"');

const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -14 128 128">` +
  `<rect x="-14" y="-14" width="128" height="128" rx="28" fill="#111"/>${body}</svg>`;
execFileSync("rsvg-convert", ["-w", "64", "-h", "64", "-o", join(web, "public/favicon.png")], { input: svg });
console.log("wrote public/favicon.png");
