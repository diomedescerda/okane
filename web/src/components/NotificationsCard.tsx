import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useI18n } from "../i18n/I18nContext";
import { currentSubscription, disablePush, enablePush, pushApi, pushSupport } from "../lib/push";

/**
 * Lets the user turn "transaction to confirm" notifications on for this
 * device. Explains the iPhone requirement (install to Home Screen) instead of
 * showing a button that cannot work.
 */
export function NotificationsCard() {
  const { t } = useI18n();
  const queryClient = useQueryClient();
  const support = pushSupport();
  const [notice, setNotice] = useState<string | null>(null);

  const configQuery = useQuery({ queryKey: ["push-config"], queryFn: pushApi.config, staleTime: Infinity });
  const stateQuery = useQuery({
    queryKey: ["push-state"],
    enabled: support === "supported",
    queryFn: async () => {
      const sub = await currentSubscription();
      if (!sub || Notification.permission !== "granted") return { on: false };
      const { subscribed } = await pushApi.status(sub.endpoint);
      return { on: subscribed };
    },
  });

  const toggle = useMutation({
    mutationFn: async (on: boolean) => {
      if (on) await enablePush(configQuery.data!.public_key);
      else await disablePush();
    },
    onSuccess: (_, on) => setNotice(on ? null : t("push.offDone")),
    onError: (err) =>
      setNotice(
        err instanceof Error && err.message === "permission-denied"
          ? t("push.denied")
          : t("common.somethingWentWrong"),
      ),
    onSettled: () => void queryClient.invalidateQueries({ queryKey: ["push-state"] }),
  });
  const test = useMutation({
    mutationFn: pushApi.test,
    onSuccess: (res) => setNotice(t("push.testSent", { count: res.sent })),
    onError: () => setNotice(t("common.somethingWentWrong")),
  });

  if (configQuery.isLoading || (support === "supported" && stateQuery.isLoading)) return null;

  let body: string;
  let action: React.ReactNode = null;
  const on = stateQuery.data?.on ?? false;
  if (!configQuery.data?.enabled) {
    body = t("push.serverOff");
  } else if (support === "needs-install") {
    body = t("push.installFirst");
  } else if (support === "unsupported") {
    body = t("push.unsupported");
  } else if (Notification.permission === "denied") {
    body = t("push.denied");
  } else if (on) {
    body = t("push.onBody");
    action = (
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary min-h-10" onClick={() => test.mutate()} disabled={test.isPending}>
          {t("push.sendTest")}
        </button>
        <button className="btn-ghost min-h-10" onClick={() => toggle.mutate(false)} disabled={toggle.isPending}>
          {t("push.turnOff")}
        </button>
      </div>
    );
  } else {
    body = t("push.offBody");
    action = (
      <button className="btn-primary min-h-10" onClick={() => toggle.mutate(true)} disabled={toggle.isPending}>
        {toggle.isPending ? t("common.working") : t("push.turnOn")}
      </button>
    );
  }

  return (
    <section
      aria-labelledby="push-title"
      className="surface-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <h2 id="push-title" className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden="true">{on ? "🔔" : "🔕"}</span>
          {t("push.title")}
        </h2>
        <p className="mt-1 text-sm text-slate-400">{body}</p>
        {notice && (
          <p role="status" className="mt-1 text-sm text-emerald-300">
            {notice}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </section>
  );
}
