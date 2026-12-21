import type { InputHTMLAttributes } from "react";

import { useI18n } from "../i18n/I18nContext";
import { HIDDEN_AMOUNT } from "../lib/privacy";
import { usePrivacy } from "../privacy/PrivacyContext";
import { NavIcon } from "./NavIcon";

/** Require an explicit reveal before displaying or editing a saved amount. */
export function AmountInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const { amountsHidden, toggleAmounts } = usePrivacy();
  const { t } = useI18n();
  if (!amountsHidden) return <input {...props} />;

  return (
    <span className="flex min-w-0 items-center gap-1">
      <input
        {...props}
        type="text"
        value={HIDDEN_AMOUNT}
        readOnly
        required={false}
        onChange={undefined}
      />
      <button
        type="button"
        className="btn-ghost shrink-0 px-2"
        onClick={toggleAmounts}
        aria-label={t("privacy.showAmounts")}
        title={t("privacy.showAmounts")}
      >
        <NavIcon name="eyeOff" />
      </button>
    </span>
  );
}
