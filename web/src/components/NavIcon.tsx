import type { ReactNode } from "react";

import { useStyle } from "../styles";

const paths = {
  palette: <path d="M12 3a9 9 0 0 0 0 18c2 0 2-1 2-2s-1-1-1-2 1-2 2-2h3a3 3 0 0 0 3-3c0-5-4-9-9-9ZM7.5 11v1m4-5v1m5 1v1" />,
  more: <><rect x="4" y="11" width="2" height="2" /><rect x="11" y="11" width="2" height="2" /><rect x="18" y="11" width="2" height="2" /></>,
  eye: <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></>,
  eyeOff: <><path d="m3 3 18 18M10 5h2c6 0 10 7 10 7s-1 2-3 4M6 6c-3 2-4 6-4 6s4 7 10 7c2 0 3 0 4-1M10 10a3 3 0 0 0 4 4" /></>,
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="2" />
      <rect x="14" y="3" width="7" height="7" rx="2" />
      <rect x="3" y="14" width="7" height="7" rx="2" />
      <rect x="14" y="14" width="7" height="7" rx="2" />
    </>
  ),
  transactions: <path d="M7 3v17m-4-4 4 4 4-4M17 21V4m-4 4 4-4 4 4" />,
  accounts: (
    <>
      <rect x="3" y="5" width="18" height="15" rx="3" />
      <path d="M3 9h18m-6 5h3" />
    </>
  ),
  banks: <path d="m3 9 9-6 9 6H3Zm0 12h18M6 12v6m6-6v6m6-6v6" />,
  rules: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="9" cy="6" r="2" />
      <circle cx="15" cy="12" r="2" />
      <circle cx="9" cy="18" r="2" />
    </>
  ),
  inbox: (
    <path d="M3 13h5l1.5 3h5l1.5-3h5M5.5 5h13L21 13v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5l2.5-8Z" />
  ),
  logout: (
    <path d="M9 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4m5-12 4 4-4 4m-6-4h12" />
  ),
} as const satisfies Record<string, ReactNode>;

export type IconName = keyof typeof paths;

export function NavIcon({ name }: { name: IconName }) {
  const { icons } = useStyle();
  return (
    <svg
      className="nav-icon"
      aria-hidden="true"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="square"
      strokeLinejoin="miter"
      shapeRendering="crispEdges"
    >
      {icons?.[name] ?? paths[name]}
    </svg>
  );
}
