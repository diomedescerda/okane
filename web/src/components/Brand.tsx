import { Seal } from "./Seal";

/** Logo: the pixel 金 seal and the おかね wordmark in the pixel face. */
export function Brand({ stacked = false }: { stacked?: boolean }) {
  return (
    <span
      role="img"
      aria-label="Okane — おかね"
      className={`inline-flex ${stacked ? "flex-col gap-4" : "gap-2.5"} items-center`}
    >
      <Seal className={`shrink-0 drop-shadow-[3px_3px_0_#0b0a0f] ${stacked ? "size-24" : "size-10 sm:size-11"}`} />
      <span
        aria-hidden="true"
        className={`leading-none text-slate-50 [text-shadow:3px_3px_0_#0b0a0f] ${stacked ? "text-4xl" : "text-[1.6rem] sm:text-3xl"}`}
      >
        おかね
      </span>
    </span>
  );
}
