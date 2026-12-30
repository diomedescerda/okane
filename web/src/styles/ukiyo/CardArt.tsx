import type { CardKind } from "../types";

const ring = <circle cx="24" cy="24" r="22" />;
const around = (count: number) => Array.from({ length: count }, (_, i) => (360 / count) * i);

/** Family crests (家紋), one per kind of account: all compass and straightedge. */
const CRESTS: Record<CardKind, React.ReactNode> = {
  // Blue ocean waves.
  credit: (
    <>
      {ring}
      {[[24, 25], [13, 34], [35, 34]].map(([x, y]) => (
        <path key={x} d={`M${x - 11} ${y}a11 11 0 0 1 22 0M${x - 7} ${y}a7 7 0 0 1 14 0M${x - 3} ${y}a3 3 0 0 1 6 0`} />
      ))}
    </>
  ),
  // Chrysanthemum.
  debit: (
    <>
      {ring}
      {around(16).map((a) => (
        <ellipse key={a} cx="24" cy="11.5" rx="3" ry="8" transform={`rotate(${a} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="4.5" fill="currentColor" />
    </>
  ),
  // Hemp leaf.
  wallet: (
    <>
      <path d="M24 2 43 13v22L24 46 5 35V13Z" />
      {around(6).map((a) => (
        <path key={a} d="M24 24V2M24 24 33.500 7.500M24 24 14.500 7.500M14.500 7.500 24 13l9.500-5.500" transform={`rotate(${a} 24 24)`} />
      ))}
    </>
  ),
  // Seven treasures: linked rings, for what is still owed.
  loan: (
    <>
      {ring}
      {around(4).map((a) => (
        <path key={a} d="M24 2a22 22 0 0 0 22 22A22 22 0 0 0 24 2ZM24 13a11 11 0 0 0 11 11 11 11 0 0 0-11-11Z" transform={`rotate(${a} 24 24)`} />
      ))}
    </>
  ),
  // Fuji under the sun.
  investment: (
    <>
      {ring}
      <circle cx="33" cy="14" r="5" fill="currentColor" />
      <path d="M5 35 20 17h6l16 19M15 23l4 3 4-4 4 4 4-3M8 39h32" />
    </>
  ),
  // Plum blossom.
  other: (
    <>
      {ring}
      {around(5).map((a) => (
        <circle key={a} cx="24" cy="13.500" r="7" transform={`rotate(${a} 24 24)`} />
      ))}
      <circle cx="24" cy="24" r="3.500" fill="currentColor" />
    </>
  ),
};

export function CrestArt({ kind }: { kind: CardKind }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinejoin="round"
      aria-hidden="true"
      className="h-[13cqw] w-auto"
    >
      {CRESTS[kind]}
    </svg>
  );
}
