// Writes the favicon and home-screen icons, the same in every style: the white
// crest on black. Needs rsvg-convert. Run: node scripts/generate-icons.ts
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

/**
 * One icon: the crest taking `fill` of the width. Home-screen icons are
 * full-bleed (the OS rounds the corners); the favicon rounds its own.
 */
function write(file: string, size: number, fill: number, radius = 0): void {
  const side = 100 / fill;
  const at = (100 - side) / 2;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${at} ${at} ${side} ${side}">` +
    `<rect x="${at}" y="${at}" width="${side}" height="${side}" rx="${side * radius}" fill="#111"/>${body}</svg>`;
  execFileSync("rsvg-convert", ["-w", `${size}`, "-h", `${size}`, "-o", join(web, "public", file)], { input: svg });
  console.log(`wrote public/${file}`);
}

write("favicon.png", 64, 0.78, 0.22);
write("apple-touch-icon.png", 180, 0.78);
write("icons/seal-192.png", 192, 0.78);
write("icons/seal-512.png", 512, 0.78);
// Maskable: keep the crest inside the 80% safe zone.
write("icons/seal-maskable-512.png", 512, 0.68);
