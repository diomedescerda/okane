import flow from "../../assets/brush/flow.png";
import { screenPoint } from "../../lib/motion";
import { JACKPOT } from "../jackpot";
import { brushMark, particles, play, sheetScene } from "../effects";
import type { StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

export const ukiyo: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(flow),
  motion: {
    // The sun opens over the new page.
    changePage(page) {
      const sun = screenPoint(page, 0.8, 0.2);
      const reach = Math.hypot(window.innerWidth, window.innerHeight);
      void play(
        page,
        { clipPath: [`circle(0px at ${sun})`, `circle(${reach}px at ${sun})`] },
        { duration: 700, easing: "ease-in-out" },
      );
    },
    ...sheetScene({
      background: "#f2e8d0",
      hidden: { translate: "0 100%" },
      covering: { translate: "0 0" },
      duration: 450,
    }),
    celebrate: (layer, from, count) =>
      particles(layer, from, { glyph: "❀", color: "#e0b04a", amount: count >= JACKPOT ? 30 : 14 }),
  },
};
