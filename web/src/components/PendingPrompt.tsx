import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { financeApi, type InboxPatch } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import { JACKPOT, celebrate } from "../lib/stage";
import { INBOX_KEYS, InboxCard, LEDGER_KEYS } from "./InboxCard";
import { Modal } from "./Modal";

/**
 * Shown once per app load when bank alerts are waiting, so they can be
 * confirmed right away instead of hunting for the inbox.
 */
export function PendingPrompt({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const { t, tError } = useI18n();
  const [undoId, setUndoId] = useState<string | null>(null);

  const inboxQuery = useQuery({ queryKey: ["inbox"], queryFn: () => financeApi.inbox() });
  const accountsQuery = useQuery({ queryKey: ["accounts"], queryFn: financeApi.accounts });
  const categoriesQuery = useQuery({ queryKey: ["categories"], queryFn: financeApi.categories });

  const items = inboxQuery.data?.items ?? [];
  const accounts = (accountsQuery.data?.accounts ?? []).filter((a) => a.is_active);
  const categories = categoriesQuery.data?.categories ?? [];
  const current = items[0];
  const readyItems = items.filter((item) => item.ready && !item.duplicate_of);

  function refresh(ledger: boolean) {
    for (const key of INBOX_KEYS) void queryClient.invalidateQueries({ queryKey: key });
    if (ledger) for (const key of LEDGER_KEYS) void queryClient.invalidateQueries({ queryKey: key });
  }

  const confirmMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch?: InboxPatch; button: Element | null }) =>
      financeApi.confirmInboxItem(id, patch),
    onSuccess: (_, { button }) => {
      celebrate(button, items.length > 1 ? 1 : JACKPOT);
      setUndoId(null);
      refresh(true);
    },
  });
  const dismissMutation = useMutation({
    mutationFn: (id: string) => financeApi.dismissInboxItem(id),
    onSuccess: (_, id) => {
      setUndoId(id);
      refresh(false);
    },
  });
  const restoreMutation = useMutation({
    mutationFn: (id: string) => financeApi.restoreInboxItem(id),
    onSuccess: () => {
      setUndoId(null);
      refresh(false);
    },
  });
  const confirmAllMutation = useMutation({
    mutationFn: async ({ ids }: { ids: string[]; button: Element }) => {
      for (const id of ids) await financeApi.confirmInboxItem(id);
    },
    onSuccess: (_, { ids, button }) => {
      celebrate(button, ids.length);
      setUndoId(null);
    },
    onSettled: () => refresh(true),
  });

  const busy =
    confirmMutation.isPending || dismissMutation.isPending || confirmAllMutation.isPending;
  const actionError = confirmMutation.error ?? dismissMutation.error ?? confirmAllMutation.error;

  // Everything handled: nothing left to ask for (keep open while an undo is on offer).
  const allDone = inboxQuery.isSuccess && !current && !undoId;
  useEffect(() => {
    if (allDone) onClose();
  }, [allDone, onClose]);
  if (!current && !undoId) return null;

  return (
    <Modal
      encounter
      title={t("inbox.promptTitle", { count: items.length })}
      onClose={onClose}
      footer={
        <>
          <Link to="/inbox" className="btn-ghost mr-auto" onClick={onClose}>
            {t("inbox.openInbox")}
          </Link>
          {readyItems.length > 1 && (
            <button
              type="button"
              className="btn-ghost"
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
          <button type="button" className="btn-secondary" onClick={onClose}>
            {t("inbox.promptLater")}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {undoId && (
          <div
            role="status"
            className="notice flex items-center justify-between gap-3 rounded-xl border border-emerald-800/50 bg-emerald-950/40 px-4 py-2.5 text-sm text-emerald-200"
          >
            <span className="min-w-0">{t("inbox.dismissed")}</span>
            <button
              type="button"
              className="btn-ghost min-h-9 shrink-0 px-3"
              onClick={() => restoreMutation.mutate(undoId)}
              disabled={restoreMutation.isPending}
            >
              {t("inbox.undo")}
            </button>
          </div>
        )}
        {actionError && (
          <p role="alert" className="text-sm text-rose-300">
            {tError(actionError)}
          </p>
        )}
        {current && (
          <InboxCard
            key={current.id}
            item={current}
            accounts={accounts}
            categories={categories}
            busy={busy}
            bare
            onConfirm={(patch, button) => confirmMutation.mutate({ id: current.id, patch, button })}
            onDismiss={() => dismissMutation.mutate(current.id)}
          />
        )}
      </div>
    </Modal>
  );
}
