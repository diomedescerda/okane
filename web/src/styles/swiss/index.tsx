import shelter from "../../assets/brush/shelter.png";
import { brushMark } from "../effects";
import type { StyleDef } from "../types";
import { SwissArt } from "./art";
import favicon from "./favicon.png";
import { icons } from "./icons";
import { meta } from "./meta";
import { closeColumns, openColumns, stampCheck, wipePage } from "./motion";
import "./style.css";

export const swiss: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(shelter),
  icons,
  CardArt: SwissArt,
  // The bank's color stays; accounts without one take a color of the grid.
  cardColor: (brand, kind) =>
    brand ??
    { credit: "#0d0d0d", debit: "#1d3fd0", wallet: "#1d3fd0", loan: "#4e4e4d", investment: "#121c48", other: "#60605f" }[kind],
  motion: {
    changePage: wipePage,
    closeScene: closeColumns,
    openScene: openColumns,
    celebrate: stampCheck,
    tally: { frames: 18, frameMs: 28, ease: (p) => 1 - (1 - p) ** 3 },
  },
};
