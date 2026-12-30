import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { financeApi, type InboxPatch } from "../api/finance";
import { ConnectModal } from "../components/ConnectModal";
import { Amount, ChannelTag, INBOX_KEYS, InboxCard, LEDGER_KEYS } from "../components/InboxCard";
import { NotificationsCard } from "../components/NotificationsCard";
import { EmptyState, ErrorMessage, Loading } from "../components/State";
import { useI18n } from "../i18n/I18nContext";
import { JACKPOT, celebrate } from "../lib/stage";

export function InboxPage() {
  const queryClient = useQueryClient();
  const { t, tError } = useI18n();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [flash, setFlash] = useState<{ message: string; undoId?: string } | null>(null);

  const inboxQuery = useQuery({
    queryKey: ["inbox"],
    queryFn: () => financeApi.inbox(),
    refetchInterval: 60_000,
  });
  const accountsQuery = useQuery({ queryKey: ["accounts"], queryFn: financeApi.accounts });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: financeApi.categories });

  const items = inboxQuery.data?.items ?? [];
  const accounts = (accountsQuery.data?.accounts ?? []).filter((a) => a.is_active);
  const categories = categoriesQuery.data?.categories ?? [];
  const current = items.find((item) => item.id === selectedId) ?? items[0];
  const rest = items.filter((item) => item.id !== current?.id);
  const readyItems = items.filter((item) => item.ready && !item.duplicate_of);

  function refresh(ledger: boolean) {
    for (const key of INBOX_KEYS) void queryClient.invalidateQueries({ queryKey: key });
    if (ledger) for (const key of LEDGER_KEYS) void queryClient.invalidateQueries({ queryKey: key });
  }

  const confirmMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch?: InboxPatch; button: Element | null }) =>
      financeApi.confirmInboxItem(id, patch),
    onSuccess: (transaction, { button }) => {
      celebrate(button, items.length > 1 ? 1 : JACKPOT);
      setSelectedId(null);
      setFlash({ message: t("inbox.saved", { account: transaction.account_name }) });
      refresh(true);
    },
    onSettled: () => refresh(false),
  });

  const dismissMutation = useMutation({
    mutationFn: (id: string) => financeApi.dismissInboxItem(id),
    onSuccess: (_, id) => {
      setSelectedId(null);
      setFlash({ message: t("inbox.dismissed"), undoId: id });
      refresh(false);
    },
  });

  const restoreMutation = useMutation({
    mutationFn: (id: string) => financeApi.restoreInboxItem(id),
    onSuccess: (_, id) => {
      setFlash(null);
      setSelectedId(id);
      refresh(false);
    },
  });

  const confirmAllMutation = useMutation({
    mutationFn: async ({ ids }: { ids: string[]; button: Element }) => {
      for (const id of ids) await financeApi.confirmInboxItem(id);
      return ids.length;
    },
    onSuccess: (count, { button }) => {
      celebrate(button, count);
      setFlash(null);
    },
    onSettled: () => {
      setSelectedId(null);
      refresh(true);
    },
  });

  const busy =
    confirmMutation.isPending || dismissMutation.isPending || confirmAllMutation.isPending;
  const actionError = confirmMutation.error ?? dismissMutation.error ?? confirmAllMutation.error;

  return (
    <>
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="page-header">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight">{t("nav.inbox")}</h1>
            <p className="mt-1 text-sm text-slate-400">{t("inbox.subtitle")}</p>
          </div>
          <button className="btn-secondary shrink-0" onClick={() => setConnectOpen(true)}>
            {t("inbox.connect")}
          </button>
        </div>

        <NotificationsCard />

        {flash && (
          <div
            role="status"
            className="notice flex items-center justify-between gap-3 rounded-xl border border-emerald-800/50 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200"
          >
            <span className="min-w-0">{flash.message}</span>
            {flash.undoId && (
              <button
                className="btn-ghost min-h-9 shrink-0 px-3"
                onClick={() => restoreMutation.mutate(flash.undoId!)}
                disabled={restoreMutation.isPending}
              >
                {t("inbox.undo")}
              </button>
            )}
          </div>
        )}

        {actionError && <ErrorMessage message={tError(actionError)} />}

        {inboxQuery.isLoading ? (
          <Loading />
        ) : inboxQuery.isError ? (
          <ErrorMessage message={t("inbox.loadFailed")} />
        ) : !current ? (
          <EmptyState icon="✓" title={t("inbox.caughtUpTitle")} description={t("inbox.caughtUpBody")}>
            <button className="btn-primary" onClick={() => setConnectOpen(true)}>
              {t("inbox.connect")}
            </button>
          </EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500">
                {t("inbox.waiting", { count: items.length })}
              </span>
              {readyItems.length > 1 && (
                <button
                  className="btn-ghost min-h-9 px-3 text-sm"
                  disabled={busy}
                  onClick={(event) =>
                    confirmAllMutation.mutate({
                      ids: readyItems.map((item) => item.id),
                      button: event.currentTarget,
                    })
                  }
                >
                  {t("inbox.confirmAllReady", { count: readyItems.length })}
                </button>
              )}
            </div>

            <InboxCard
              key={current.id}
              item={current}
              accounts={accounts}
              categories={categories}
              busy={busy}
              onConfirm={(patch, button) => confirmMutation.mutate({ id: current.id, patch, button })}
              onDismiss={() => dismissMutation.mutate(current.id)}
            />

            {rest.length > 0 && (
              <section aria-labelledby="inbox-later" className="space-y-2">
                <h2
                  id="inbox-later"
                  className="text-xs font-medium uppercase tracking-[0.18em] text-slate-500"
                >
                  {t("inbox.later")}
                </h2>
                <ul className="space-y-2">
                  {rest.map((item) => (
                    <li key={item.id}>
                      <button
                        className="surface-card flex w-full items-center gap-3 px-4 py-3 text-left transition hover:border-slate-600"
                        onClick={() => setSelectedId(item.id)}
                      >
                        <ChannelTag item={item} />
                        <span className="min-w-0 flex-1 truncate text-sm">{item.description}</span>
                        <Amount item={item} />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
      {connectOpen && <ConnectModal onClose={() => setConnectOpen(false)} />}
    </>
  );
}

