import type { CardKind } from "../types";

/*
 * Card drawings: solid geometry on one 48×24 module grid, in the card's ink.
 */
const ART: Record<CardKind, string> = {
  credit: "M12 0a12 12 0 1 1 0 24a12 12 0 1 1 0-24ZM28 0a12 12 0 0 1 0 24Z",
  debit: "M0 0h24v24H0ZM28 24V4a20 20 0 0 1 20 20Z",
  wallet: "M0 0a24 24 0 0 1 24 24h-5A19 19 0 0 0 0 5ZM0 9a15 15 0 0 1 15 15h-5A10 10 0 0 0 0 14ZM0 18a6 6 0 0 1 6 6H0Z",
  loan: "M0 0h10v24H0ZM12 6h10v18H12ZM24 12h10v12H24ZM36 18h10v6H36Z",
  investment: "M0 18h10v6H0ZM12 12h10v12H12ZM24 6h10v18H24ZM36 0h10v24H36Z",
  other: "M0 0h12v12H0ZM24 0h12v12H24ZM12 12h12v12H12ZM36 12h12v12H36Z",
};

export function SwissArt({ kind }: { kind: CardKind }) {
  return (
    <svg viewBox="0 0 48 24" aria-hidden="true" fill="currentColor" className="h-[10cqw] w-auto">
      <path d={ART[kind]} />
    </svg>
  );
}
