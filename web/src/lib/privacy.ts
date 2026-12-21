export const AMOUNTS_STORAGE_KEY = "okane.amountsHidden";
export const HIDDEN_AMOUNT = "••••";

export function readAmountsHidden(): boolean {
  try {
    return window.localStorage.getItem(AMOUNTS_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeAmountsHidden(hidden: boolean): void {
  try {
    window.localStorage.setItem(AMOUNTS_STORAGE_KEY, String(hidden));
  } catch {
    // Keep the toggle working when browser storage is unavailable.
  }
}

/** Replace the entire formatted value so neither magnitude nor sign is exposed. */
export function privateFormatter<Args extends unknown[]>(
  formatter: (...args: Args) => string,
  hidden: boolean,
): (...args: Args) => string {
  return (...args) => hidden ? HIDDEN_AMOUNT : formatter(...args);
}
