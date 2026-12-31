import type { StyleDef } from "../types";
import { popCoins } from "./coins";
import { closeIris, openIris } from "./iris";
import { meta } from "./meta";
import { PixelSeal } from "./PixelSeal";
import { scrollRooms } from "./rooms";

/** The original look. Its CSS is the default in index.css, and its fonts always load. */
export const bit: StyleDef = {
  meta,
  favicon: "/favicon-66.png",
  Mark: PixelSeal,
  motion: {
    changePage: scrollRooms,
    closeScene: closeIris,
    openScene: openIris,
    celebrate: popCoins,
  },
};
