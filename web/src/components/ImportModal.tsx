import { usePrivateAmounts } from "../privacy/PrivacyContext";
import { useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { financeApi, type Account, type ImportPreview, type ImportResult } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import { Modal } from "./Modal";

export function ImportModal({ account, onClose }: { account: Account; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { formatSigned } = usePrivateAmounts();
  const { t, tCategory, tError } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  function fail(err: unknown) {
    setError(tError(err, "importModal.failed"));
  }

  const previewMutation = useMutation({
    mutationFn: (f: File) => financeApi.importStatement(account.id, f, false),
    onSuccess: (data) => {
      setError(null);
      setPreview(data.preview ?? null);
    },
    onError: fail,
  });

  const commitMutation = useMutation({
    mutationFn: (f: File) => financeApi.importStatement(account.id, f, true),
    onSuccess: (data) => {
      setError(null);
      setResult(data.result ?? null);
      void queryClient.invalidateQueries({ queryKey: ["transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["accounts"] });
      void queryClient.invalidateQueries({ queryKey: ["summary"] });
      void queryClient.invalidateQueries({ queryKey: ["summary", "months"] });
    },
    onError: fail,
  });

  function onPick(f: File | null) {
    setFile(f);
    setPreview(null);
    setResult(null);
    setError(null);
  }

  const pending = previewMutation.isPending || commitMutation.isPending;

  return (
    <Modal
      title={t("importModal.title", { name: account.name })}
      onClose={onClose}
      footer={
        result ? (
          <button type="button" className="btn-primary" onClick={onClose}>
            {t("common.done")}
          </button>
        ) : (
          <>
            <button type="button" className="btn-ghost" onClick={onClose} disabled={pending}>
              {t("common.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!file || pending}
              onClick={() => {
                if (!file) return;
                if (preview) {
                  commitMutation.mutate(file);
                } else {
                  previewMutation.mutate(file);
                }
              }}
            >
              {pending
                ? t("common.working")
                : preview
                  ? t("importModal.importButton", { count: preview.total })
                  : t("importModal.previewButton")}
            </button>
          </>
        )
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-400">
          {t("importModal.uploadHint", {
            bank: account.institution_name || t("importModal.yourBank"),
          })}
        </p>

        <input
          ref={inputRef}
          type="file"
          accept=".csv,.ofx,.qfx,text/csv,application/x-ofx"
          className="block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-800 file:px-3 file:py-2 file:text-sm file:text-slate-200 hover:file:bg-slate-700"
          onChange={(e) => onPick(e.target.files?.[0] ?? null)}
        />

        {error && <p className="text-sm text-rose-400">{error}</p>}

        {preview && !result && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
              <span>{t("importModal.transactionsFound", { count: preview.total })}</span>
              {preview.date_from && (
                <span>
                  {preview.date_from} → {preview.date_to}
                </span>
              )}
              {preview.existing > 0 && (
                <span className="text-amber-400">
                  {t("importModal.alreadyImported", { count: preview.existing })}
                </span>
              )}
              {preview.repeated > 0 && (
                <span className="text-amber-400">
                  {t("importModal.repeatedInFile", { count: preview.repeated })}
                </span>
              )}
              {preview.skipped > 0 && (
                <span>{t("importModal.rowsSkipped", { count: preview.skipped })}</span>
              )}
            </div>

            <div
              className="max-h-72 overflow-auto rounded-lg border border-slate-800"
              role="region"
              aria-label={t("importModal.previewButton")}
              tabIndex={0}
            >
              <table className="w-full min-w-[32rem] text-sm">
                <thead className="sticky top-0 bg-slate-900 text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2">{t("transactions.colDate")}</th>
                    <th className="px-3 py-2">{t("transactions.colDescription")}</th>
                    <th className="px-3 py-2">{t("transactions.colCategory")}</th>
                    <th className="px-3 py-2 text-right">{t("transactions.colAmount")}</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.map((row, index) => (
                    <tr key={index} className="border-t border-slate-800">
                      <td className="whitespace-nowrap px-3 py-2 text-slate-400">{row.date}</td>
                      <td className="px-3 py-2">
                        <span className={row.duplicate ? "text-slate-500" : "text-slate-200"}>
                          {row.description}
                        </span>
                        {row.duplicate && (
                          <span className="ml-2 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] uppercase text-amber-400">
                            {t("importModal.badgeAlreadyImported")}
                          </span>
                        )}
                        {row.repeated && (
                          <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-400">
                            {t("importModal.badgeInFile")}
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2">
                        {row.category_name ? (
                          <span className="inline-flex items-center gap-1 text-xs">
                            {tCategory(row.category_slug, row.category_name)}
                            {row.category_source === "rule" && (
                              <span className="rounded bg-sky-500/10 px-1 py-px text-[10px] font-medium uppercase text-sky-400">
                                R
                              </span>
                            )}
                            {row.category_source === "ai" && (
                              <span className="rounded bg-violet-500/10 px-1 py-px text-[10px] font-medium uppercase text-violet-400">
                                AI
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-600">—</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                        {formatSigned(row.amount, account.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.truncated && (
              <p className="text-xs text-slate-500">
                {t("importModal.truncatedNote", {
                  shown: preview.rows.length,
                  total: preview.total,
                })}
              </p>
            )}
          </div>
        )}

        {result && (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
            <p className="font-medium text-emerald-400">{t("importModal.finishedTitle")}</p>
            <p className="mt-1 text-slate-300">
              {t("importModal.finishedSummary", {
                imported: result.imported,
                duplicate: result.duplicate,
                skipped: result.skipped,
              })}
            </p>
          </div>
        )}
      </div>
    </Modal>
  );
}
