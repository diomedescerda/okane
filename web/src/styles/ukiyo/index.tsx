import crest from "../../assets/brand/crest.svg";
import { maskMark } from "../effects";
import type { StyleDef } from "../types";
import { CrestArt } from "./CardArt";
import { cardColor } from "./cardColor";
import { icons } from "./icons";
import { meta } from "./meta";
import { celebrate, closeScene, openScene, sunReveal } from "./motion";
import "./style.css";

export const ukiyo: StyleDef = {
  meta,
  loadFonts: () => import("./fonts"),
  Mark: maskMark(crest),
  icons,
  CardArt: CrestArt,
  cardColor,
  motion: {
    changePage: sunReveal,
    closeScene,
    openScene,
    celebrate,
    tally: { frames: 24, frameMs: 32, ease: (t) => 1 - (1 - t) ** 3 },
  },
};
