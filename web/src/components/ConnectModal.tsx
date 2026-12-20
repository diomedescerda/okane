import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";

import { financeApi, type IngestToken } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import { formatDate } from "../lib/format";
import { Modal } from "./Modal";
import { ErrorMessage } from "./State";

const WEBHOOK_URL = `${window.location.origin}/api/v1/ingest`;

export function ConnectModal({ onClose }: { onClose: () => void }) {
  const { t, tError } = useI18n();
  const queryClient = useQueryClient();
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<string | null>(null);

  const tokensQuery = useQuery({ queryKey: ["ingest-tokens"], queryFn: financeApi.ingestTokens });
  const tokens = tokensQuery.data ?? [];

  const createMutation = useMutation({
    mutationFn: () => financeApi.createIngestToken(label.trim()),
    onSuccess: (res) => {
      setCreated(res.token);
      setLabel("");
      void queryClient.invalidateQueries({ queryKey: ["ingest-tokens"] });
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => financeApi.deleteIngestToken(id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["ingest-tokens"] }),
  });

  function onCreate(event: FormEvent) {
    event.preventDefault();
    if (!createMutation.isPending) createMutation.mutate();
  }

  function onRevoke(token: IngestToken) {
    if (window.confirm(t("connect.revokeConfirm", { label: token.label }))) {
      deleteMutation.mutate(token.id);
    }
  }

  const error = createMutation.error ?? deleteMutation.error;

  return (
    <Modal title={t("connect.title")} onClose={onClose}>
      <div className="space-y-5 text-sm">
        <p className="text-slate-400">{t("connect.intro")}</p>

        <div>
          <span className="label">{t("connect.webhookUrl")}</span>
          <CopyField value={WEBHOOK_URL} />
        </div>

        <section className="space-y-2" aria-labelledby="connect-tokens">
          <h3 id="connect-tokens" className="label">
            {t("connect.tokens")}
          </h3>
          {created && (
            <div className="space-y-1.5 rounded-lg border border-emerald-800/60 bg-emerald-950/40 p-3">
              <p className="text-emerald-200">{t("connect.copyOnce")}</p>
              <CopyField value={created} />
            </div>
          )}
          {tokens.length === 0 && !tokensQuery.isLoading ? (
            <p className="text-slate-500">{t("connect.noTokens")}</p>
          ) : (
            <ul className="divide-y divide-slate-800 rounded-lg border border-slate-800">
              {tokens.map((token) => (
                <li key={token.id} className="flex items-center gap-3 px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{token.label}</p>
                    <p className="text-xs text-slate-500">
                      {token.last_used_at
                        ? t("connect.lastUsed", { date: formatDate(token.last_used_at) })
                        : t("connect.neverUsed")}
                    </p>
                  </div>
                  <button
                    className="btn-ghost min-h-9 px-3 text-rose-300"
                    onClick={() => onRevoke(token)}
                    disabled={deleteMutation.isPending}
                  >
                    {t("connect.revoke")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form onSubmit={onCreate} className="flex gap-2">
            <input
              className="input min-w-0 flex-1"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              placeholder={t("connect.labelPlaceholder")}
              maxLength={60}
              aria-label={t("connect.create")}
            />
            <button type="submit" className="btn-primary shrink-0" disabled={createMutation.isPending}>
              {t("connect.create")}
            </button>
          </form>
          {error && <ErrorMessage message={tError(error)} />}
        </section>

        <Steps
          title={t("connect.gmailTitle")}
          steps={[t("connect.gmailStep1"), t("connect.gmailStep2"), t("connect.gmailStep3")]}
        />
        <Steps
          title={t("connect.iphoneTitle")}
          steps={[t("connect.iphoneStep1"), t("connect.iphoneStep2"), t("connect.iphoneStep3")]}
        />
        <p className="rounded-lg bg-slate-900 px-3 py-2 text-xs text-slate-400">{t("connect.walletNote")}</p>
      </div>
    </Modal>
  );
}

function Steps({ title, steps }: { title: string; steps: string[] }) {
  return (
    <section className="space-y-2">
      <h3 className="font-medium text-slate-200">{title}</h3>
      <ol className="list-decimal space-y-1.5 pl-5 text-slate-400 marker:text-slate-600">
        {steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

function CopyField({ value }: { value: string }) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked; the value stays selectable.
    }
  }
  return (
    <div className="flex gap-2">
      <input
        className="input min-w-0 flex-1 font-mono text-xs"
        value={value}
        readOnly
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" className="btn-secondary shrink-0" onClick={copy}>
        {copied ? t("connect.copied") : t("connect.copy")}
      </button>
    </div>
  );
}
