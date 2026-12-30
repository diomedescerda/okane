import flow from "../../assets/brush/flow.png";
import { brushMark } from "../effects";
import type { StyleDef } from "../types";
import { noirCardColor, NoirCardArt } from "./cards";
import favicon from "./favicon.png";
import { meta } from "./meta";
import { crossfade, curtainScenes, gild } from "./motion";
import "./style.css";

export const noir: StyleDef = {
  meta,
  favicon,
  loadFonts: () => import("./fonts"),
  Mark: brushMark(flow),
  CardArt: NoirCardArt,
  cardColor: noirCardColor,
  motion: {
    changePage: crossfade,
    ...curtainScenes(flow),
    celebrate: gild(flow),
    // A figure that settles slowly, like a balance beam.
    tally: { frames: 30, frameMs: 30, ease: (p) => 1 - (1 - p) ** 3 },
  },
};
