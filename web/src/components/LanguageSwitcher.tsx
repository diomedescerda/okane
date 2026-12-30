import { useI18n } from "../i18n/I18nContext";
import { LANGUAGE_LABELS, SUPPORTED_LANGUAGES } from "../lib/i18n";

export function LanguageSwitcher({ className = "" }: { className?: string }) {
  const { language, setLanguage, t } = useI18n();

  return (
    <div
      role="group"
      aria-label={t("common.language")}
      className={`segmented inline-flex items-center bg-slate-950 p-0.5 text-xs ${className}`.trim()}
    >
      {SUPPORTED_LANGUAGES.map((lang) => {
        const info = LANGUAGE_LABELS[lang];
        const active = language === lang;
        return (
          <button
            key={lang}
            type="button"
            data-lang={lang}
            aria-label={info.native}
            aria-pressed={active}
            onClick={() => setLanguage(lang)}
            className={`min-h-8 px-2 py-1 sm:px-2.5 ${
              active
                ? ""
                : "text-slate-400 hover:bg-slate-800 hover:text-slate-100"
            }`}
          >
            <span className="sm:hidden">{info.short}</span>
            <span className="hidden sm:inline">{info.native}</span>
          </button>
        );
      })}
    </div>
  );
}
