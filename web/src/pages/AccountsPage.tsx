import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { financeApi, type Account } from "../api/finance";
import { AccountModal } from "../components/AccountModal";
import { ImportModal } from "../components/ImportModal";
import { PixelCard } from "../components/PixelCard";
import { EmptyState, ErrorMessage, Loading } from "../components/State";
import { useI18n } from "../i18n/I18nContext";
import { isBeingDeleted } from "../lib/motion";

export function AccountsPage() {
  const queryClient = useQueryClient();
  const { t, tAccountType, tError } = useI18n();
  const [modal, setModal] = useState<{ account?: Account } | null>(null);
  const [importModal, setImportModal] = useState<{ account: Account } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const accountsQuery = useQuery({ queryKey: ["accounts"], queryFn: financeApi.accounts });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => financeApi.deleteAccount(id),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["summary"] });
      void queryClient.invalidateQueries({ queryKey: ["months"] });
    },
    onError: (err) => {
      setError(tError(err, "accounts.deleteFailed"));
    },
  });

  const accounts = accountsQuery.data?.accounts ?? [];

  function onDelete(account: Account) {
    if (window.confirm(t("accounts.deleteConfirm", { name: account.name }))) {
      deleteMutation.mutate(account.id);
    }
  }

  return (
    <>
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="page-header">
          <h1 className="text-2xl font-semibold tracking-tight">{t("nav.accounts")}</h1>
          <button className="btn-primary" onClick={() => setModal({})}>
            {t("accounts.newAccount")}
          </button>
        </div>

        <ErrorMessage message={error} />

        {accountsQuery.isLoading ? (
          <Loading />
        ) : accounts.length === 0 ? (
          <EmptyState
            icon="🏦"
            title={t("accounts.emptyTitle")}
            description={t("accounts.emptyDescription")}
          >
            <button className="btn-primary" onClick={() => setModal({})}>
              {t("accounts.addFirstAccount")}
            </button>
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {accounts.map((account) => (
              <li
                key={account.id}
                className={`flex min-w-0 flex-col gap-3 ${isBeingDeleted(deleteMutation, account.id) ? "defeated" : ""}`}
              >
                <button
                  type="button"
                  className="block text-left transition-transform duration-75 hover:-translate-x-0.5 hover:-translate-y-0.5"
                  onClick={() => setModal({ account })}
                  aria-label={`${t("common.edit")}: ${account.name}`}
                >
                  <PixelCard account={account} />
                </button>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-xs text-slate-400">
                  <span>
                    {tAccountType(account.type)} · {account.transaction_count}{" "}
                    {t("accounts.colTransactions").toLowerCase()}
                    {!account.is_active && ` · ${t("accounts.inactive")}`}
                  </span>
                  <span className="flex gap-1">
                    <button className="btn-ghost min-h-9 px-2" onClick={() => setImportModal({ account })}>
                      {t("accounts.import")}
                    </button>
                    <button className="btn-ghost min-h-9 px-2" onClick={() => setModal({ account })}>
                      {t("common.edit")}
                    </button>
                    <button
                      className="btn-ghost min-h-9 px-2 text-rose-300 hover:text-rose-200"
                      onClick={() => onDelete(account)}
                      disabled={deleteMutation.isPending}
                    >
                      {t("common.delete")}
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        {accounts.length > 0 && (
          <p className="text-sm text-slate-500">
            {t("accounts.footerNotePrefix")}{" "}
            <Link to="/transactions" className="text-emerald-400 hover:text-emerald-300">
              {t("accounts.footerNoteLink")}
            </Link>
            .
          </p>
        )}
      </div>

      {modal && <AccountModal account={modal.account} onClose={() => setModal(null)} />}
      {importModal && (
        <ImportModal account={importModal.account} onClose={() => setImportModal(null)} />
      )}
    </>
  );
}
