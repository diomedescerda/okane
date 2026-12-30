import { SEAL_COLORS, SEAL_SIZE, sealPixels } from "../../lib/seal";

const PIXELS = sealPixels();

/** The pixel 金 seal, drawn with crisp SVG rectangles at any size. */
export function PixelSeal({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${SEAL_SIZE} ${SEAL_SIZE}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {PIXELS.map(([x, y, c]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={SEAL_COLORS[c]} />
      ))}
    </svg>
  );
}
