import { usePrivateAmounts } from "../privacy/PrivacyContext";
import type { Account } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import type { TranslationKey } from "../lib/i18n";
import { useStyle } from "../styles";
import type { CardKind } from "../styles/types";
import { Seal } from "./Seal";
import { Tally } from "./Tally";

/** Draws a small bitmap ("." = empty) as crisp SVG rectangles. */
export function Sprite({
  rows,
  palette,
  className,
}: {
  rows: readonly string[];
  palette: Record<string, string>;
  className?: string;
}) {
  const width = Math.max(...rows.map((r) => r.length));
  return (
    <svg
      viewBox={`0 0 ${width} ${rows.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
      className={className}
    >
      {rows.flatMap((row, y) =>
        [...row].map((c, x) =>
          palette[c] ? <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill={palette[c]} /> : null,
        ),
      )}
    </svg>
  );
}

const CHIP = [
  ".YYYYYYYYY.",
  "YYODYYYDOYY",
  "YOOODYDOOOY",
  "YDDDDDDDDDY",
  "YOOODYDOOOY",
  "YYODYYYDOYY",
  ".YYYYYYYYY.",
];
const CHIP_COLORS = { Y: "#ffd75e", O: "#d89a00", D: "#7a5500" };

const WAVES = [
  "W..W..W.",
  ".W..W..W",
  ".W..W..W",
  ".W..W..W",
  ".W..W..W",
  "W..W..W.",
];

const PHONE = [
  ".KKKKKKK.",
  "KSSSSSSSK",
  "KSGGGGGSK",
  "KSGWWWGSK",
  "KSGGGGGSK",
  "KSGWWWGSK",
  "KSGGGGGSK",
  "KSSSSSSSK",
  "KSSSWSSSK",
  ".KKKKKKK.",
];
const PHONE_COLORS = { K: "#0b0a0f", S: "#35333f", G: "#58c947", W: "#eafbe6" };

const COIN = [
  "..YYYYY..",
  ".YOOOOOY.",
  "YOODDDOOY",
  "YOODOOOOY",
  "YOODDDOOY",
  "YOOOODOOY",
  "YOODDDOOY",
  ".YOOOOOY.",
  "..YYYYY..",
];
const COIN_COLORS = { Y: "#ffd75e", O: "#f8b800", D: "#7a5500" };

const CHART = [
  "........W",
  ".......WW",
  "....W.W.W",
  "...WWW..W",
  "W.W.....W",
  "WW......W",
  "WWWWWWWWW",
];

const KIND_LABEL: Record<CardKind, TranslationKey> = {
  credit: "card.credit",
  debit: "card.debit",
  wallet: "card.wallet",
  loan: "card.loan",
  investment: "card.investment",
  other: "card.other",
};

// 16-bit accent per kind when the bank has no brand color.
const KIND_COLOR: Record<CardKind, string> = {
  credit: "#d82800",
  debit: "#0058f8",
  wallet: "#8a4fd0",
  loan: "#d89a00",
  investment: "#268a1f",
  other: "#4a4855",
};

export function cardKind(account: Account): CardKind {
  if (account.type === "credit_card") return "credit";
  if (account.type === "loan") return "loan";
  if (account.type === "investment") return "investment";
  if (account.institution_type === "wallet") return "wallet";
  if (account.type === "checking" || account.type === "savings") return "debit";
  return "other";
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(hex: string, amount: number): string {
  const rgb = hexToRgb(hex) ?? [74, 72, 85];
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + amount * (amount > 0 ? 255 - c : c))));
  return `rgb(${f(rgb[0])}, ${f(rgb[1])}, ${f(rgb[2])})`;
}

function isLight(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

/** The color of an account's card, unless the style has other plans for it. */
function useCardColor(): (account: Account) => string {
  const { cardColor } = useStyle();
  return (account) => {
    const kind = cardKind(account);
    const brand = hexToRgb(account.institution_color ?? "") ? account.institution_color! : null;
    return cardColor?.(brand, kind) ?? brand ?? KIND_COLOR[kind];
  };
}

/** Pixel art for the middle of a card; the ink comes from the card's text color. */
function PixelArt({ kind }: { kind: CardKind }) {
  if (kind === "wallet") return <Sprite rows={PHONE} palette={PHONE_COLORS} className="h-[15cqw] w-auto" />;
  if (kind === "loan") return <Sprite rows={COIN} palette={COIN_COLORS} className="h-[12cqw] w-auto" />;
  if (kind === "investment") {
    return <Sprite rows={CHART} palette={{ W: "currentColor" }} className="h-[10cqw] w-auto" />;
  }
  return (
    <>
      <Sprite rows={CHIP} palette={CHIP_COLORS} className="h-[8cqw] w-auto" />
      <Sprite rows={WAVES} palette={{ W: "currentColor" }} className="h-[6cqw] w-auto opacity-80" />
    </>
  );
}

/**
 * A bank card for an account: brand color, a drawing per kind of account, last
 * digits and balance. Its look is .bank-card in index.css.
 */
export function BankCard({ account, className }: { account: Account; className?: string }) {
  const { formatMoney } = usePrivateAmounts();
  const { t, tAccountType } = useI18n();
  const { CardArt = PixelArt } = useStyle();
  const kind = cardKind(account);
  const base = useCardColor()(account);
  const balance = Number(account.balance_current);
  const issuer = account.institution_name || t("accounts.manual");

  return (
    <div
      className={`bank-card relative aspect-[1.586] w-full select-none ${account.is_active ? "" : "opacity-50 grayscale"} ${className ?? ""}`}
      data-card={kind}
      data-ink={isLight(base) ? "dark" : "light"}
      style={
        {
          "--bank": base,
          "--bank-hi": shade(base, 0.28),
          "--bank-lo": shade(base, -0.38),
        } as React.CSSProperties
      }
    >
      <div className="bank-card-face absolute inset-0 flex flex-col justify-between p-[7%]">
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            {account.institution_logo_url && (
              <span className="card-logo grid size-7 shrink-0 place-items-center p-0.5">
                <img src={account.institution_logo_url} alt="" className="size-full object-contain" loading="lazy" />
              </span>
            )}
            <span className="card-text card-issuer truncate text-sm leading-tight">{issuer}</span>
          </span>
          <span className="tag card-tag shrink-0">{t(KIND_LABEL[kind])}</span>
        </div>

        <div className="card-art flex items-center gap-3">
          <CardArt kind={kind} />
          {account.mask && (
            <span
              className="card-text card-number font-display ml-auto text-[4.2cqw] tracking-widest"
              aria-label={t("card.endingIn", { mask: account.mask })}
            >
              •••• {account.mask}
            </span>
          )}
        </div>

        <div className="flex items-end justify-between gap-2">
          <span className="card-text card-name min-w-0 truncate text-sm leading-tight">
            {/* Avoid "Bancolombia … Bancolombia": show the type when the name is the bank. */}
            {account.name.trim().toLowerCase() === issuer.trim().toLowerCase()
              ? tAccountType(account.type)
              : account.name}
          </span>
          <span
            className="card-text card-balance font-display shrink-0 text-[5cqw] tabular-nums"
            data-negative={balance < 0}
          >
            {formatMoney(account.balance_current, account.currency)}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * One card that sums up every active account: total balance (net worth), the
 * cash / investment / debt split, and a swatch per bank. In the color of the logo.
 */
export function TotalCard({
  accounts,
  netWorth,
  currency,
  liquidCash,
  investments,
  debt,
  className,
}: {
  accounts: Account[];
  /** Undefined while it loads. */
  netWorth: number | undefined;
  currency: string;
  liquidCash: number;
  investments: number;
  debt: number;
  className?: string;
}) {
  const { formatMoney } = usePrivateAmounts();
  const { t } = useI18n();
  const active = accounts.filter((a) => a.is_active);
  const cardColor = useCardColor();
  const stats: { label: string; value: number; negative?: boolean }[] = [
    { label: t("dashboard.liquidCash"), value: liquidCash },
    ...(investments !== 0 ? [{ label: t("dashboard.investments"), value: investments }] : []),
    { label: t("dashboard.liabilitiesDebt"), value: debt, negative: true },
  ];

  return (
    <div
      className={`bank-card relative aspect-[1.586] w-full select-none ${className ?? ""}`}
      data-card="total"
      data-ink="light"
    >
      <div className="bank-card-face absolute inset-0 flex flex-col justify-between p-[7%]">
        <div className="flex items-center justify-between gap-2">
          <Seal className="card-mark h-[11cqw] w-auto shrink-0" />
          <span className="flex shrink-0 items-center gap-1" aria-label={t("card.accounts", { count: active.length })}>
            {active.slice(0, 6).map((a) => (
              <span
                key={a.id}
                title={a.name}
                className="card-swatch bank-color size-[3.4cqw]"
                style={{ "--bank": cardColor(a) } as React.CSSProperties}
              />
            ))}
            <span className="tag card-tag ml-1">{t("card.accounts", { count: active.length })}</span>
          </span>
        </div>

        <div>
          <div className="card-label text-[3.6cqw] uppercase tracking-wider opacity-85">{t("dashboard.netWorth")}</div>
          <div
            className="card-total font-display mt-[1.5cqw] truncate text-[7.2cqw] leading-tight tabular-nums"
            title={netWorth === undefined ? undefined : formatMoney(netWorth, currency)}
          >
            <Tally
              id="net-worth"
              value={netWorth}
              format={(value) => formatMoney(value, currency).replace("\u2212", "-")}
            />
          </div>
        </div>

        <dl className="card-stats grid gap-[3cqw]" style={{ gridTemplateColumns: `repeat(${stats.length}, minmax(0, 1fr))` }}>
          {stats.map((s) => (
            <div key={s.label} className="min-w-0">
              <dt className="truncate text-[3.2cqw] leading-tight opacity-85">{s.label}</dt>
              <dd className="card-text truncate text-[4.2cqw] leading-tight tabular-nums">
                {s.negative && s.value > 0 ? "-" : ""}
                {formatMoney(Math.abs(s.value), currency)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
