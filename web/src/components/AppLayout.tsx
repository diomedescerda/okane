import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";

import { financeApi } from "../api/finance";
import { useAuth } from "../auth/AuthContext";
import { resyncPush, setAppBadge } from "../lib/push";
import { useI18n } from "../i18n/I18nContext";
import type { TranslationKey } from "../lib/i18n";
import { irisOpen } from "../lib/iris";
import { captureGhost, roomStep, scrollRooms, type Ghost } from "../lib/motion";
import { Brand } from "./Brand";
import { ConnectionStatus } from "./ConnectionStatus";
import { HeaderMenu } from "./HeaderMenu";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { NavIcon } from "./NavIcon";
import { PendingPrompt } from "./PendingPrompt";
import { Seal } from "./Seal";
import { resetTallies } from "./Tally";
import { usePrivacy } from "../privacy/PrivacyContext";

const NAV: ReadonlyArray<{
  to: string;
  labelKey: TranslationKey;
  mobileLabelKey: TranslationKey;
  icon: "overview" | "inbox" | "transactions" | "accounts" | "banks" | "rules";
  desktopOnly?: boolean;
}> = [
  { to: "/", labelKey: "nav.overview", mobileLabelKey: "nav.overview", icon: "overview" },
  // On phones the inbox lives in the header (with its badge) so the bottom
  // bar keeps five comfortable targets.
  { to: "/inbox", labelKey: "nav.inbox", mobileLabelKey: "nav.inbox", icon: "inbox", desktopOnly: true },
  {
    to: "/transactions",
    labelKey: "nav.transactions",
    mobileLabelKey: "nav.activity",
    icon: "transactions",
  },
  {
    to: "/accounts",
    labelKey: "nav.accounts",
    mobileLabelKey: "nav.accounts",
    icon: "accounts",
  },
  { to: "/banks", labelKey: "nav.banks", mobileLabelKey: "nav.banks", icon: "banks" },
  { to: "/rules", labelKey: "nav.rules", mobileLabelKey: "nav.rules", icon: "rules" },
];
const BOTTOM_NAV = NAV.filter((item) => !item.desktopOnly);

/** The current page. Going to another one scrolls the screen to it, like changing rooms. */
function Room() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const shownPath = useRef(pathname);
  const page = useRef<HTMLDivElement>(null);
  const leaving = useRef<Ghost>(null);

  const trackPage = useCallback((node: HTMLDivElement) => {
    page.current = node;
    return () => {
      leaving.current = captureGhost(node);
    };
  }, []);

  // By now the old page is gone and the new one is in place, but not painted yet.
  useLayoutEffect(() => {
    if (shownPath.current === pathname) return;
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    const step = roomStep(shownPath.current, pathname, wide);
    const ghost = leaving.current;
    shownPath.current = pathname;
    leaving.current = null;
    // Back and forward restore their own scroll position, and iOS already slides
    // the screen when you swipe back, so those pages just fade in.
    if (navigationType === "POP") return;
    window.scrollTo(0, 0);
    scrollRooms(page.current!, ghost, step);
  }, [pathname, navigationType]);

  return (
    <div key={pathname} ref={trackPage} className="page-content">
      <Outlet />
    </div>
  );
}

/** The red block behind the selected tab. It glides to the next one instead of jumping. */
function TabCursor({ index, count }: { index: number; count: number }) {
  if (index < 0) return null;
  return (
    <span
      aria-hidden="true"
      className="tab-cursor"
      style={{ "--tab": index, "--tabs": count } as CSSProperties}
    />
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { language, t } = useI18n();
  const { amountsHidden, toggleAmounts } = usePrivacy();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const queryClient = useQueryClient();
  const inboxCount = useQuery({
    queryKey: ["inbox-count"],
    queryFn: financeApi.inboxCount,
    refetchInterval: 60_000,
  });
  const pending = inboxCount.data?.pending ?? 0;

  // The shell stays mounted between pages, so each page change refreshes an old count.
  useEffect(() => {
    void queryClient.refetchQueries(
      { queryKey: ["inbox-count"], stale: true },
      { cancelRefetch: false },
    );
  }, [pathname, queryClient]);

  useEffect(() => {
    if (inboxCount.data) setAppBadge(pending);
  }, [inboxCount.data, pending]);

  useEffect(() => {
    void resyncPush();
  }, []);

  // The next person to sign in starts counting from zero.
  useEffect(() => resetTallies, []);

  // The scene opens first; only then can a waiting alert jump out.
  const [entered, setEntered] = useState(false);
  useLayoutEffect(() => {
    let left = false;
    void irisOpen().then(() => {
      if (!left) setEntered(true);
    });
    return () => {
      left = true;
    };
  }, []);

  // Offered once each time the app is opened or signed into, which is when this mounts.
  const promptOffered = useRef(false);
  const [promptOpen, setPromptOpen] = useState(false);
  const closePrompt = useCallback(() => setPromptOpen(false), []);
  useEffect(closePrompt, [pathname, closePrompt]);
  useEffect(() => {
    if (!entered || promptOffered.current || !inboxCount.data) return;
    promptOffered.current = true;
    // On the inbox itself the items are already in front of the user.
    if (pending > 0 && pathname !== "/inbox") setPromptOpen(true);
  }, [entered, inboxCount.data, pending, pathname]);

  useEffect(() => {
    const active = NAV.find((item) => item.to === pathname);
    const pageTitle = active ? t(active.labelKey) : "Okane";
    document.title = `${pageTitle} · おかね`;
  }, [pathname, language, t]);

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="app-shell flex">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-emerald-400 p-3 text-slate-950 focus:not-sr-only focus:absolute focus:left-4 focus:top-4"
      >
        {t("layout.skipToContent")}
      </a>
      <aside className="app-sidebar sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r-[3px] border-[#0b0a0f] bg-slate-900 px-4 pb-6 pt-[max(2rem,env(safe-area-inset-top))] shadow-[3px_0_0_var(--color-slate-700)] lg:flex">
        <Link
          to="/"
          aria-label={t("layout.okaneOverview")}
          className="mb-10 self-start px-2"
        >
          <Brand />
        </Link>
        <div className="mb-3 px-3 text-[10px] font-medium uppercase tracking-[0.2em] text-slate-500">
          {t("layout.yourFinances")}
        </div>
        <nav
          aria-label={t("layout.mainNavigation")}
          className="relative grid auto-rows-fr gap-(--tab-gap) [--tab-gap:6px]"
        >
          <TabCursor index={NAV.findIndex((item) => item.to === pathname)} count={NAV.length} />
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `group relative flex min-h-12 items-center gap-3 border-[3px] border-transparent pl-7 pr-3 text-sm ${isActive ? "active text-white [text-shadow:2px_2px_0_#5a1000]" : "text-slate-300 hover:border-slate-700 hover:bg-slate-800"}`
              }
            >
              <span aria-hidden="true" className="blink absolute left-2 hidden text-xs group-[.active]:block">
                ▶
              </span>
              <NavIcon name={item.icon} />
              {t(item.labelKey)}
              {item.icon === "inbox" && pending > 0 && (
                <span
                  key={pending}
                  className="pop ml-auto border-2 border-[#0b0a0f] bg-amber-400 px-1.5 text-xs leading-5 tabular-nums text-[#0b0a0f] [text-shadow:none]"
                  aria-label={t("inbox.badgeLabel", { count: pending })}
                >
                  {pending}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto px-3 pt-8">
          <Seal className="mb-3 size-8 opacity-60" />
          <p className="text-xs leading-relaxed text-slate-500">
            {t("layout.taglineLine1")}
            <br />
            {t("layout.taglineLine2")}
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-header sticky top-0 z-20 flex items-center justify-between gap-2 px-3.5 sm:px-6 lg:px-8">
          <Link
            to="/"
            aria-label={t("layout.okaneOverview")}
            className="header-brand shrink-0 lg:hidden"
          >
            <Brand />
          </Link>
          <div className="hidden min-w-0 text-sm text-slate-400 lg:block">
            <span className="block text-[10px] uppercase tracking-[0.18em] text-slate-500">
              {t("layout.clearerView")}
            </span>
            <span className="block truncate">
              {user?.name
                ? t("layout.welcomeBackName", { name: user.name })
                : t("layout.welcomeBack")}
            </span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-0.5 lg:gap-2">
            <NavLink
              to="/inbox"
              className={({ isActive }) =>
                `btn-ghost header-icon relative shrink-0 lg:hidden ${isActive ? "text-rose-200" : ""}`
              }
              aria-label={
                pending > 0 ? t("inbox.badgeLabel", { count: pending }) : t("nav.inbox")
              }
            >
              <NavIcon name="inbox" />
              {pending > 0 && (
                <span key={pending} className="pop absolute -right-1.5 -top-1.5 min-w-5 border-2 border-[#0b0a0f] bg-amber-400 px-0.5 text-center text-[11px] leading-4 tabular-nums text-[#0b0a0f]">
                  {pending > 99 ? "99+" : pending}
                </span>
              )}
            </NavLink>
            <button
              type="button"
              onClick={toggleAmounts}
              aria-pressed={amountsHidden}
              aria-label={t(amountsHidden ? "privacy.showAmounts" : "privacy.hideAmounts")}
              title={t(amountsHidden ? "privacy.showAmounts" : "privacy.hideAmounts")}
              className={`btn-ghost header-icon privacy-toggle shrink-0 ${amountsHidden ? "text-amber-300" : ""}`}
            >
              <NavIcon key={String(amountsHidden)} name={amountsHidden ? "eyeOff" : "eye"} />
            </button>
            <div className="hidden lg:block"><LanguageSwitcher /></div>
            {/* A new page closes the menu, also when you got there with Back. */}
            <HeaderMenu key={pathname} onLogout={onLogout} />
            <button
              onClick={onLogout}
              className="btn-ghost hidden shrink-0 gap-2 px-3 lg:inline-flex"
              aria-label={t("layout.signOut")}
            >
              <NavIcon name="logout" />
              <span className="hidden sm:inline">{t("layout.signOut")}</span>
            </button>
          </div>
        </header>
        <ConnectionStatus />
        <main
          id="main-content"
          className="app-main min-w-0 flex-1 px-3.5 pt-5 sm:px-6 sm:pt-8 lg:px-8"
        >
          <Room />
        </main>
      </div>

      <nav
        aria-label={t("layout.mobileNavigation")}
        className="mobile-nav fixed inset-x-0 bottom-0 z-30 lg:hidden"
      >
        <div className="relative mx-auto grid max-w-xl grid-cols-5 gap-(--tab-gap) [--tab-gap:2px] sm:[--tab-gap:4px]">
          <TabCursor
            index={BOTTOM_NAV.findIndex((item) => item.to === pathname)}
            count={BOTTOM_NAV.length}
          />
          {BOTTOM_NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              aria-label={t(item.labelKey)}
              className={({ isActive }) =>
                `relative flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 border-[3px] border-transparent px-1 text-[11px] leading-tight ${isActive ? "active text-white [text-shadow:1px_1px_0_#5a1000]" : "text-slate-400 hover:bg-slate-800"}`
              }
            >
              <NavIcon name={item.icon} />
              <span className="max-w-full truncate">{t(item.mobileLabelKey)}</span>
            </NavLink>
          ))}
        </div>
      </nav>
      {promptOpen && <PendingPrompt onClose={closePrompt} />}
    </div>
  );
}
