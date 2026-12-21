import { useEffect, useId, useRef, useState } from "react";

import { useI18n } from "../i18n/I18nContext";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES } from "../lib/i18n";
import { NavIcon } from "./NavIcon";

export function HeaderMenu({ onLogout }: { onLogout: () => Promise<void> }) {
  const { language, setLanguage, t } = useI18n();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <div
      ref={rootRef}
      className="relative lg:hidden"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          setOpen(false);
          triggerRef.current?.focus();
        }
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`btn-ghost header-icon ${open ? "bg-slate-800 text-slate-50" : ""}`}
        aria-label={t("layout.preferences")}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen(!open)}
      >
        <NavIcon name="more" />
      </button>
      {open && (
        <div id={panelId} className="header-menu absolute right-0 top-full mt-3 w-56 border-2 border-slate-700 bg-slate-900 p-2 shadow-[4px_4px_0_#0b0a0f]">
          <div role="group" aria-label={t("common.language")}>
            <p className="px-3 pb-1 pt-2 text-[10px] uppercase tracking-widest text-slate-500">
              {t("common.language")}
            </p>
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                aria-pressed={language === lang}
                onClick={() => {
                  setLanguage(lang);
                  setOpen(false);
                  triggerRef.current?.focus();
                }}
                className={`flex min-h-11 w-full items-center justify-between px-3 text-sm hover:bg-slate-800 ${language === lang ? "text-amber-300" : "text-slate-300"}`}
              >
                <span lang={lang}>{LANGUAGE_LABELS[lang].native}</span>
                {language === lang && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
          <div className="mt-2 border-t border-slate-700 pt-2">
            <button type="button" onClick={() => { setOpen(false); void onLogout(); }} className="flex min-h-11 w-full items-center gap-3 px-3 text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-100">
              <NavIcon name="logout" />
              {t("layout.signOut")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
