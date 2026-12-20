import { api } from "../api/client";

/** Browser-side Web Push helpers. */

export type PushSupport = "supported" | "unsupported" | "needs-install";

export function pushSupport(): PushSupport {
  const capable =
    "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (capable) return "supported";
  // iOS only exposes Web Push to apps opened from the Home Screen.
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone ? "needs-install" : "unsupported";
}

export interface PushConfig {
  enabled: boolean;
  public_key: string;
}

export const pushApi = {
  config: () => api.get<PushConfig>("/api/v1/push/config"),
  subscribe: (sub: PushSubscriptionJSON) => api.post<void>("/api/v1/push/subscribe", sub),
  unsubscribe: (endpoint: string) => api.post<void>("/api/v1/push/unsubscribe", { endpoint }),
  status: (endpoint: string) => api.post<{ subscribed: boolean }>("/api/v1/push/status", { endpoint }),
  test: () => api.post<{ sent: number }>("/api/v1/push/test"),
};

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const padded = (base64url + "=".repeat((4 - (base64url.length % 4)) % 4))
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // The worker registers on load in production; wait for it.
  return navigator.serviceWorker.ready;
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "supported") return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** Asks permission (must run from a tap) and registers this device. */
export async function enablePush(publicKey: string): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("permission-denied");
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // A subscription made with another server key cannot be reused.
    const existing = sub.options.applicationServerKey;
    const wanted = keyBytes(publicKey);
    const same =
      existing &&
      new Uint8Array(existing).length === wanted.length &&
      new Uint8Array(existing).every((b, i) => b === wanted[i]);
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  await pushApi.subscribe(sub.toJSON());
}

export async function disablePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await pushApi.unsubscribe(sub.endpoint).catch(() => {});
  await sub.unsubscribe();
}

/**
 * Re-attaches an existing browser subscription to the signed-in user. Runs on
 * app start so a device keeps getting notifications after the server pruned
 * it or someone else signed in on it before.
 */
export async function resyncPush(): Promise<void> {
  if (pushSupport() !== "supported" || Notification.permission !== "granted") return;
  const sub = await currentSubscription();
  if (sub) await pushApi.subscribe(sub.toJSON()).catch(() => {});
}

/** Mirrors the pending count on the home-screen icon where supported. */
export function setAppBadge(count: number): void {
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  if (count > 0) void nav.setAppBadge?.(count).catch(() => {});
  else void nav.clearAppBadge?.().catch(() => {});
}
