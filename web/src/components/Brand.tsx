import { Seal } from "./Seal";

/** Logo: the ┐お crest in the active style and the おかね wordmark. */
export function Brand({ stacked = false }: { stacked?: boolean }) {
  return (
    <span
      role="img"
      aria-label="Okane — おかね"
      className={`brand inline-flex ${stacked ? "flex-col gap-4" : "gap-2.5"} items-center`}
    >
      <Seal className={`brand-mark shrink-0 ${stacked ? "size-24" : "size-10 sm:size-11"}`} />
      <span
        aria-hidden="true"
        className={`brand-word leading-none ${stacked ? "text-4xl" : "text-[1.6rem] sm:text-3xl"}`}
      >
        おかね
      </span>
    </span>
  );
}
