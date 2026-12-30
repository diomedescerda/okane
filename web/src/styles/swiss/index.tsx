import shelter from "../../assets/brush/shelter.png";
import { brushMark, sheetScene, stamp } from "../effects";
import type { StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

export const swiss: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(shelter),
  motion: {
    ...sheetScene({
      background: "#f4f4f2",
      hidden: { clipPath: "inset(0 100% 0 0)" },
      covering: { clipPath: "inset(0)" },
      duration: 320,
      easing: "cubic-bezier(0.7, 0, 0.2, 1)",
    }),
    celebrate: (layer) =>
      stamp(layer, { text: "✓", color: "#1d3fd0", font: '"Zen Kaku Gothic New", sans-serif' }),
  },
};
