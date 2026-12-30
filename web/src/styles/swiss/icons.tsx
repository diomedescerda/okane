import type { StyleDef } from "../types";

/** A solid module: filled, without the icon's stroke. */
const block = (d: string) => <path d={d} fill="currentColor" stroke="none" />;

/** Pictograms on one 24 grid: square corners, solid blocks, even lines. */
export const icons: NonNullable<StyleDef["icons"]> = {
  overview: block("M3 3h8v11H3zM13 3h8v6h-8zM13 11h8v10h-8zM3 16h8v5H3z"),
  inbox: (
    <>
      <path d="M4 4h16v16H4z" />
      {block("M4 13h5v3h6v-3h5v7H4z")}
    </>
  ),
  transactions: <path d="M3 8h17M15 3l5 5-5 5M21 16H4M9 11l-5 5 5 5" />,
  accounts: (
    <>
      <path d="M3 5h18v14H3zM14 15h3" />
      {block("M3 8h18v3.5H3z")}
    </>
  ),
  banks: (
    <>
      {block("M12 2l10 6v1H2V8zM4 11h3v7H4zM10.5 11h3v7h-3zM17 11h3v7h-3zM2 19.5h20V22H2z")}
    </>
  ),
  rules: (
    <>
      <path d="M3 5.5h18M3 12h18M3 18.5h18" />
      {block("M6 3h5v5H6zM13 9.5h5v5h-5zM8 16h5v5H8z")}
    </>
  ),
  logout: <path d="M11 4H4v16h7M9 12h11M15 7l5 5-5 5" />,
  eye: (
    <>
      <path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7Z" />
      {block("M9 9h6v6H9z")}
    </>
  ),
  eyeOff: <path d="M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7ZM4 3l16 18" />,
  palette: (
    <>
      <path d="M4 4h16v16H4zM12 12h8" />
      {block("M4 4h8v16H4zM12 12h8v8h-8z")}
    </>
  ),
  more: block("M3 10h4v4H3zM10 10h4v4h-4zM17 10h4v4h-4z"),
};
