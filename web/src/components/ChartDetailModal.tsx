import { usePrivateAmounts } from "../privacy/PrivacyContext";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { financeApi, monthRange, type Transaction } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import {
  filterByDay,
  filterByMerchant,
  filterByWeekday,
  netOf,
  type CategoryParetoItem,
} from "../lib/analytics";
import { formatDate, formatMonthLong, getWeekdayLabels } from "../lib/format";
import { Modal } from "./Modal";
import { ErrorMessage } from "./State";

/** What the user tapped on a dashboard chart. */
export type ChartDetailSpec =
  | { kind: "category"; item: CategoryParetoItem }
  | { kind: "merchant"; key: string; name: string }
  | { kind: "weekday"; index: number }
  | { kind: "day"; day: number }
  | { kind: "month" };

interface ChartDetailModalProps {
  spec: ChartDetailSpec;
  /** "YYYY-MM" of the month the charts show. */
  month: string;
  currency: string;
  /** The month's transactions the charts were computed from (undefined while loading). */
  monthTransactions?: Transaction[];
  /** How many transactions the month really has; more than were loaded means truncated. */
  monthTotal?: number;
  onClose: () => void;
}

/**
 * The detail behind a dashboard chart: the transactions that make up the bar,
 * slice, row or day the user tapped. Category lists come straight from the API,
 * so they are exact; the rest are cut from the month's loaded transactions with
 * the same filters the charts use, and say so when the month had more.
 */
export function ChartDetailModal({
  spec,
  month,
  currency,
  monthTransactions,
  monthTotal,
  onClose,
}: ChartDetailModalProps) {
  const { formatSigned } = usePrivateAmounts();
  const { language, t, tCategory, tError } = useI18n();

  const categoryKey = spec.kind === "category" ? spec.item.key : null;
  const categoryQuery = useQuery({
    queryKey: ["transactions", "chart-detail", month, categoryKey],
    enabled: spec.kind === "category",
    queryFn: () => {
      if (spec.kind !== "category") throw new Error("not a category detail");
      const range = monthRange(month);
      return financeApi.transactions({
        category_id: spec.item.categoryId,
        uncategorized: spec.item.categoryId ? undefined : true,
        direction: "out",
        from: range.from,
        to: range.to,
        limit: 200,
      });
    },
  });

  const { transactions, total, loading } = useMemo(() => {
    let list: Transaction[] | undefined;
    let count: number | undefined;
    let isLoading = false;
    switch (spec.kind) {
      case "category":
        list = categoryQuery.data?.transactions;
        count = categoryQuery.data?.total;
        isLoading = categoryQuery.isLoading;
        break;
      case "merchant":
        list = monthTransactions && filterByMerchant(monthTransactions, spec.key);
        count = monthTotal;
        isLoading = !monthTransactions;
        break;
      case "weekday":
        list = monthTransactions && filterByWeekday(monthTransactions, spec.index);
        count = monthTotal;
        isLoading = !monthTransactions;
        break;
      case "day":
        list = monthTransactions && filterByDay(monthTransactions, month, spec.day);
        count = monthTotal;
        isLoading = !monthTransactions;
        break;
      case "month":
        list = monthTransactions;
        count = monthTotal;
        isLoading = !monthTransactions;
        break;
    }
    const sorted = [...(list ?? [])].sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
    return { transactions: sorted, total: count, loading: isLoading };
  }, [spec, month, monthTransactions, monthTotal, categoryQuery.data, categoryQuery.isLoading]);

  // Lists cut from the month's transactions are partial when the month was
  // longer than what the dashboard loaded; category lists are partial only
  // when the category alone exceeds one page.
  const sourceLength = spec.kind === "category" ? transactions.length : monthTransactions?.length ?? 0;
  const truncated = total !== undefined && total > sourceLength;

  const labels = getWeekdayLabels(language);
  let title: string;
  switch (spec.kind) {
    case "category":
      title = `${spec.item.icon} ${spec.item.categoryId ? tCategory(spec.item.slug, spec.item.name) : t("common.uncategorized")}`;
      break;
    case "merchant":
      title = spec.name;
      break;
    case "weekday":
      title = t("chartDetail.weekdayTitle", { day: labels[spec.index] });
      break;
    case "day":
      title = `${formatMonthLong(month, language)} · ${t("dashboard.dayOfMonth", { day: spec.day })}`;
      break;
    case "month":
      title = t("chartDetail.monthTitle", { month: formatMonthLong(month, language) });
      break;
  }

  const net = netOf(transactions);

  return (
    <Modal title={title} onClose={onClose}>
      {categoryQuery.error && spec.kind === "category" ? (
        <ErrorMessage message={tError(categoryQuery.error, "common.somethingWentWrong")} />
      ) : loading ? (
        <p className="py-6 text-center text-sm text-slate-400">{t("chartDetail.loading")}</p>
      ) : transactions.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-400">{t("chartDetail.empty")}</p>
      ) : (
        <>
          <div className="mb-3 flex items-baseline justify-between gap-3 text-sm">
            <span className="text-slate-400">
              {spec.kind === "month" ? t("chartDetail.net") : t("chartDetail.total")}
              {" · "}
              {transactions.length === 1
                ? t("dashboard.transactionCount.one", { count: transactions.length })
                : t("dashboard.transactionCount.other", { count: transactions.length })}
            </span>
            <span
              className={`font-mono font-semibold tabular-nums ${net >= 0 ? "text-emerald-300" : "text-rose-300"}`}
            >
              {formatSigned(net, currency)}
            </span>
          </div>
          {truncated && (
            <p className="notice mb-3 rounded-lg border border-amber-800/50 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
              {t("chartDetail.truncated", { shown: sourceLength, total: total ?? sourceLength })}
            </p>
          )}
          <ul className="divide-y divide-slate-800/80">
            {transactions.map((tx) => (
              <li key={tx.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center border border-slate-800 bg-slate-950/70 text-base">
                    {tx.category_icon || (tx.direction === "in" ? "↗" : "↙")}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-medium text-slate-100">{tx.description}</div>
                    <div className="break-words text-xs text-slate-500">
                      {formatDate(tx.occurred_at, language)} · {tx.account_name}
                      {tx.category_name ? ` · ${tCategory(tx.category_slug, tx.category_name)}` : ""}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 font-mono font-semibold tabular-nums ${
                    tx.direction === "in" ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {formatSigned(
                    tx.direction === "in" ? Math.abs(Number(tx.amount)) : -Math.abs(Number(tx.amount)),
                    tx.currency,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
