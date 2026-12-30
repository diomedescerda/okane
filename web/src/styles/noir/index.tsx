import flow from "../../assets/brush/flow.png";
import { brushMark, sheetScene, shine } from "../effects";
import type { StyleDef } from "../types";
import favicon from "./favicon.png";
import { meta } from "./meta";
import "./style.css";

export const noir: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(flow),
  motion: {
    ...sheetScene({
      background: "#0b0b0c",
      hidden: { opacity: 0 },
      covering: { opacity: 1 },
      duration: 500,
    }),
    celebrate: (layer) =>
      shine(layer, { color: "#d9bd8055" }),
  },
};
