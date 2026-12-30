import { useI18n } from "../i18n/I18nContext";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES } from "../lib/i18n";
import { NavIcon } from "./NavIcon";
import { Popover } from "./Popover";
import { StylePicker } from "./StylePicker";

export function HeaderMenu({ onLogout }: { onLogout: () => Promise<void> }) {
  const { language, setLanguage, t } = useI18n();

  return (
    <Popover icon="more" label={t("layout.preferences")} className="lg:hidden" panelClassName="w-64">
      {(close) => (
        <>
          <StylePicker onPick={close} />
          <div role="group" aria-label={t("common.language")} className="mt-2 border-t border-slate-700 pt-2">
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
                  close();
                }}
                className={`menu-item flex min-h-11 w-full items-center justify-between px-3 text-sm hover:bg-slate-800 ${language === lang ? "text-amber-300" : "text-slate-300"}`}
              >
                <span lang={lang}>{LANGUAGE_LABELS[lang].native}</span>
                {language === lang && <span aria-hidden="true">✓</span>}
              </button>
            ))}
          </div>
          <div className="mt-2 border-t border-slate-700 pt-2">
            <button
              type="button"
              onClick={() => {
                close();
                void onLogout();
              }}
              className="menu-item flex min-h-11 w-full items-center gap-3 px-3 text-sm text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            >
              <NavIcon name="logout" />
              {t("layout.signOut")}
            </button>
          </div>
        </>
      )}
    </Popover>
  );
}
