import { useI18n } from "../i18n/I18nContext";
import { switchStyle } from "../lib/stage";
import { STYLES, useStyle } from "../styles";
import { STYLE_METAS } from "../styles/boot";
import { Popover } from "./Popover";

/** Every style as a small sample of itself. */
export function StylePicker({ onPick }: { onPick: () => void }) {
  const { t } = useI18n();
  const active = useStyle();

  return (
    <div role="group" aria-label={t("style.title")}>
      <p className="px-1 pb-2 pt-1 text-[10px] uppercase tracking-widest text-slate-500">
        {t("style.title")}
      </p>
      <div className="grid grid-cols-2 gap-2 p-1">
        {STYLE_METAS.map(({ id, name, subtitle }) => {
          const { Mark } = STYLES[id];
          return (
            <button
              key={id}
              type="button"
              data-swatch={id}
              aria-pressed={active.meta.id === id}
              aria-label={subtitle ? `${name} ${subtitle}` : name}
              className="style-swatch"
              onClick={() => {
                onPick();
                void switchStyle(id);
              }}
            >
              <span className="flex w-full items-center justify-between gap-1">
                <Mark className="swatch-mark" />
                {subtitle && <span lang="ja" className="swatch-name">{subtitle}</span>}
              </span>
              <span className="swatch-name">{name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The style picker behind its own button. On phones it lives in the HeaderMenu instead. */
export function StyleMenu({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <Popover icon="palette" label={t("style.title")} className={className} panelClassName="w-72">
      {(close) => <StylePicker onPick={close} />}
    </Popover>
  );
}
