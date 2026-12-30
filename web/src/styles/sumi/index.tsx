import seal from "../../assets/brush/seal.png";
import { brushMark, sheetScene, stamp } from "../effects";
import type { StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

export const sumi: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(seal),
  motion: {
    ...sheetScene({
      background: "#f5f0e8",
      hidden: { opacity: 0 },
      covering: { opacity: 1 },
      duration: 400,
    }),
    celebrate: (layer) =>
      stamp(layer, { text: "済", color: "#14402a", font: '"Yuji Syuku", serif' }),
  },
};
