import seal from "../../assets/brush/seal.png";
import { screenPoint } from "../../lib/motion";
import { brushMark, play, sheetScene, stamp } from "../effects";
import type { StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

export const showa: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(seal),
  motion: {
    // A new slide drops into the projector.
    changePage(page) {
      const middle = screenPoint(page, 0.5, 0.5);
      void play(
        page,
        { rotate: ["-4deg", "0deg"], translate: ["110% 0", "0 0"], transformOrigin: [middle, middle] },
        { duration: 420, easing: "cubic-bezier(0.3, 1.3, 0.5, 1)" },
      );
    },
    ...sheetScene({
      background: "#efe3c2",
      hidden: { translate: "110% 0" },
      covering: { translate: "0 0" },
      duration: 420,
    }),
    celebrate: (layer) =>
      stamp(layer, { text: "得", color: "#1f6f68", font: '"Reggae One", sans-serif' }),
  },
};
