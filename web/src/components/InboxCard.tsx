import { useState, type CSSProperties, type FormEvent } from "react";

import {
  categoryGroups,
  type Account,
  type Category,
  type Direction,
  type InboxItem,
  type InboxPatch,
} from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import { dateInputToISO, formatDate, isoToDateInput } from "../lib/format";
import { usePrivateAmounts } from "../privacy/PrivacyContext";
import { AmountInput } from "./AmountInput";

export const INBOX_KEYS = [["inbox"], ["inbox-count"]] as const;
export const LEDGER_KEYS = [["transactions"], ["summary"], ["months"], ["accounts"]] as const;

export function Amount({ item }: { item: InboxItem }) {
  const { formatMoney } = usePrivateAmounts();
  if (!item.amount) return <span className="text-sm text-slate-500">—</span>;
  const tone = item.direction === "in" ? "text-emerald-300" : item.direction === "out" ? "text-rose-300" : "text-slate-200";
  const sign = item.direction === "in" ? "+" : item.direction === "out" ? "−" : "";
  return (
    <span className={`shrink-0 text-sm font-medium tabular-nums ${tone}`}>
      {sign}
      {formatMoney(item.amount)}
    </span>
  );
}

export function ChannelTag({ item }: { item: InboxItem }) {
  const { t } = useI18n();
  const label =
    item.channel === "email" ? t("inbox.viaEmail") : item.channel === "sms" ? t("inbox.viaSms") : t("inbox.viaManual");
  return (
    <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-slate-300">
      {label}
    </span>
  );
}

export function InboxCard({
  item,
  accounts,
  categories,
  busy,
  bare = false,
  onConfirm,
  onDismiss,
}: {
  item: InboxItem;
  accounts: Account[];
  categories: Category[];
  busy: boolean;
  /** Drop the card chrome when already rendered inside a dialog. */
  bare?: boolean;
  /** Gets the button that was pressed too, so the success effect starts there. */
  onConfirm: (patch: InboxPatch, button: Element | null) => void;
  onDismiss: () => void;
}) {
  const { t, tCategory } = useI18n();
  const [direction, setDirection] = useState<Direction | "">(item.direction ?? "");
  const [amount, setAmount] = useState(item.amount ? String(Number(item.amount)) : "");
  const [description, setDescription] = useState(item.description);
  const [accountId, setAccountId] = useState(item.account_id ?? "");
  const suggestedId = item.category_id ? "" : (item.suggested_category_id ?? "");
  const [categoryId, setCategoryId] = useState(item.category_id ?? suggestedId);
  const initialDate = isoToDateInput(item.occurred_at ?? item.received_at);
  const [date, setDate] = useState(initialDate);

  const groups = direction ? categoryGroups(categories, direction) : [];
  const amountValue = Number(amount);
  const canConfirm =
    !busy && direction !== "" && accountId !== "" && description.trim() !== "" &&
    Number.isFinite(amountValue) && amountValue > 0;

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canConfirm) return;
    const patch: InboxPatch = {};
    if (direction && direction !== item.direction) patch.direction = direction;
    if (amountValue !== Number(item.amount ?? NaN)) patch.amount = amount.trim();
    if (description.trim() !== item.description) patch.description = description.trim();
    if (accountId !== (item.account_id ?? "")) patch.account_id = accountId || null;
    if (categoryId !== (item.category_id ?? "")) patch.category_id = categoryId || null;
    if (date !== initialDate) patch.occurred_at = dateInputToISO(date);
    onConfirm(patch, (event.nativeEvent as SubmitEvent).submitter);
  }

  function switchDirection(next: Direction) {
    if (next === direction) return;
    setDirection(next);
    setCategoryId("");
  }

  return (
    <form onSubmit={submit} className={`next-card space-y-4 ${bare ? "" : "surface-card p-4 sm:p-5"}`}
      aria-label={t("inbox.upNext")}>
      <div className="flex flex-wrap items-center gap-2">
        <ChannelTag item={item} />
        {item.institution_name && (
          <span className="flex items-center gap-1.5 text-sm text-slate-300">
            <span
              className="bank-color size-2.5 rounded-full"
              style={{ "--bank": item.institution_color || "#8c9f90" } as CSSProperties}
              aria-hidden="true"
            />
            {item.institution_name}
          </span>
        )}
        {item.mask && <span className="text-xs tabular-nums text-slate-500">•••• {item.mask}</span>}
        <span className="ml-auto text-xs text-slate-500">{formatDate(item.received_at)}</span>
      </div>

      {item.duplicate_of && (
        <p className="notice rounded-lg border border-amber-800/50 bg-amber-950/30 px-3 py-2 text-sm text-amber-200">
          <strong className="font-medium">{t("inbox.likelyDuplicate")}.</strong> {t("inbox.duplicateHint")}
        </p>
      )}
      {item.parser === "partial" && (
        <p className="notice rounded-lg border border-sky-800/50 bg-sky-950/30 px-3 py-2 text-sm text-sky-200">
          {t("inbox.partial")}
        </p>
      )}

      <div className="choice grid grid-cols-2 gap-2 rounded-lg bg-slate-950 p-1">
        {(
          [
            { value: "out", label: t("transactionModal.expense") },
            { value: "in", label: t("transactionModal.income") },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={direction === option.value}
            onClick={() => switchDirection(option.value)}
            className={`min-h-11 rounded-md px-3 py-1.5 text-sm font-medium transition ${
              direction === option.value
                ? option.value === "out"
                  ? "bg-rose-500/20 text-rose-300"
                  : "bg-emerald-500/20 text-emerald-300"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="form-grid">
        <label className="block">
          <span className="label">{t("transactionModal.amountLabel")}</span>
          <AmountInput
            className="input text-lg tabular-nums"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            required
          />
        </label>
        <label className="block">
          <span className="label">{t("transactionModal.dateLabel")}</span>
          <input type="date" className="input" value={date} onChange={(event) => setDate(event.target.value)} />
        </label>
      </div>

      <label className="block">
        <span className="label">{t("transactionModal.descriptionLabel")}</span>
        <input
          className="input"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={200}
          required
        />
      </label>

      <div className="form-grid">
        <label className="block">
          <span className="label">{t("transactionModal.accountLabel")}</span>
          <select
            className="input"
            value={accountId}
            onChange={(event) => setAccountId(event.target.value)}
            required
          >
            <option value="">{t("inbox.chooseAccount")}</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
                {account.mask ? ` ·${account.mask}` : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className="label">{t("transactionModal.categoryLabel")}</span>
          <select
            className="input"
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
            disabled={!direction}
          >
            <option value="">{t("common.uncategorized")}</option>
            {groups.map((group) => {
              const groupLabel = tCategory(group.slug, group.label);
              return (
                <optgroup key={group.slug ?? group.label} label={group.icon ? `${group.icon} ${groupLabel}` : groupLabel}>
                  {group.options.map((category) => {
                    const label = tCategory(category.slug, category.name);
                    return (
                      <option key={category.id} value={category.id}>
                        {category.icon ? `${category.icon} ${label}` : label}
                      </option>
                    );
                  })}
                </optgroup>
              );
            })}
          </select>
          {suggestedId !== "" && categoryId === suggestedId && (
            <span className="mt-1.5 block text-xs text-amber-300">{t("inbox.suggestedCategory")}</span>
          )}
        </label>
      </div>

      <details className="rounded-lg bg-slate-950/60 px-3 py-2 text-sm">
        <summary className="cursor-pointer select-none text-slate-400">{t("inbox.originalMessage")}</summary>
        {item.subject && <p className="mt-2 font-medium text-slate-300">{item.subject}</p>}
        <p className="mt-1 whitespace-pre-wrap break-words text-slate-400">{item.body}</p>
        {item.sender && <p className="mt-2 break-all text-xs text-slate-500">{item.sender}</p>}
      </details>

      <div className="grid grid-cols-[auto_1fr] gap-2 pt-1">
        <button type="button" className="btn-secondary" onClick={onDismiss} disabled={busy}>
          {t("inbox.dismiss")}
        </button>
        <button type="submit" className="btn-primary" disabled={!canConfirm}>
          {busy ? t("inbox.confirming") : t("inbox.confirm")}
        </button>
      </div>
    </form>
  );
}
