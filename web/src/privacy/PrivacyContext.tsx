import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { formatCompactMoney, formatMoney, formatSigned } from "../lib/format";
import { AMOUNTS_STORAGE_KEY, privateFormatter, readAmountsHidden, writeAmountsHidden } from "../lib/privacy";

const PrivacyContext = createContext<{
  amountsHidden: boolean;
  toggleAmounts: () => void;
} | null>(null);

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [amountsHidden, setAmountsHidden] = useState(readAmountsHidden);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key === AMOUNTS_STORAGE_KEY || event.key === null) {
        setAmountsHidden(readAmountsHidden());
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const value = useMemo(() => ({
    amountsHidden,
    toggleAmounts: () => {
      const next = !amountsHidden;
      writeAmountsHidden(next);
      setAmountsHidden(next);
    },
  }), [amountsHidden]);

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy() {
  const value = useContext(PrivacyContext);
  if (!value) throw new Error("usePrivacy must be used inside <PrivacyProvider>");
  return value;
}

/** Use for displayed amounts, including tooltips and accessible labels. */
export function usePrivateAmounts() {
  const { amountsHidden } = usePrivacy();
  return {
    formatMoney: privateFormatter(formatMoney, amountsHidden),
    formatSigned: privateFormatter(formatSigned, amountsHidden),
    formatCompactMoney: privateFormatter(formatCompactMoney, amountsHidden),
  };
}
