import type { StyleDef } from "../types";

export const icons: StyleDef["icons"] = {
  // The sun over the sea.
  overview: (
    <>
      <circle cx="12" cy="8" r="4.5" />
      <path d="M2 20a5 5 0 0 1 10 0 5 5 0 0 1 10 0M5 20a2 2 0 0 1 4 0m6 0a2 2 0 0 1 4 0" />
    </>
  ),
  // A two-roofed storehouse.
  banks: (
    <path d="M12 2v2M4 9c4-1 6-2.500 8-5 2 2.500 4 4 8 5M7 9v3M17 9v3M2 15c4-.500 6-1.500 8-3h4c2 1.500 4 2.500 8 3M5 15v6m14-6v6M3 21h18M10 21v-4h4v4" />
  ),
};
