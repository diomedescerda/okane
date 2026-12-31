import crest from "../../assets/brand/crest.svg";
import { maskMark } from "../effects";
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
  Mark: maskMark(crest),
  CardArt: NoirCardArt,
  cardColor: noirCardColor,
  motion: {
    changePage: crossfade,
    ...curtainScenes(crest),
    celebrate: gild(crest),
    // A figure that settles slowly, like a balance beam.
    tally: { frames: 30, frameMs: 30, ease: (p) => 1 - (1 - p) ** 3 },
  },
};
