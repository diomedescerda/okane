import type { Account } from "../api/finance";
import { useI18n } from "../i18n/I18nContext";
import type { TranslationKey } from "../lib/i18n";
import { formatMoney } from "../lib/format";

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

type CardKind = "credit" | "debit" | "wallet" | "loan" | "investment" | "other";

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

/**
 * A pixel-art bank card for an account: brand color, stepped corners, chip
 * (or phone / coin / chart), last digits and balance.
 */
export function PixelCard({ account, className }: { account: Account; className?: string }) {
  const { t, tAccountType } = useI18n();
  const kind = cardKind(account);
  const base = hexToRgb(account.institution_color ?? "") ? account.institution_color! : KIND_COLOR[kind];
  const light = isLight(base);
  const ink = light ? "#17161d" : "#fffaf0";
  const inkShadow = light ? "rgba(255,255,255,0.45)" : "#0b0a0f";
  const balance = Number(account.balance_current);
  const issuer = account.institution_name || t("accounts.manual");

  return (
    <div
      className={`pixel-card relative aspect-[1.586] w-full select-none ${account.is_active ? "" : "opacity-50 grayscale"} ${className ?? ""}`}
      style={
        {
          "--card": base,
          "--card-hi": shade(base, 0.28),
          "--card-lo": shade(base, -0.38),
          color: ink,
        } as React.CSSProperties
      }
    >
      <div className="pixel-card-face absolute inset-0 flex flex-col justify-between p-[7%]">
        <div className="flex items-start justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            {account.institution_logo_url && (
              <span className="grid size-7 shrink-0 place-items-center bg-white p-0.5 shadow-[2px_2px_0_#0b0a0f]">
                <img src={account.institution_logo_url} alt="" className="size-full object-contain" loading="lazy" />
              </span>
            )}
            <span className="truncate text-sm leading-tight" style={{ textShadow: `2px 2px 0 ${inkShadow}` }}>
              {issuer}
            </span>
          </span>
          <span
            className="pixel-tag shrink-0 bg-[#0b0a0f]/25"
            style={{ textShadow: `1px 1px 0 ${inkShadow}` }}
          >
            {t(KIND_LABEL[kind])}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {kind === "wallet" ? (
            <Sprite rows={PHONE} palette={PHONE_COLORS} className="h-[15cqw] w-auto" />
          ) : kind === "loan" ? (
            <Sprite rows={COIN} palette={COIN_COLORS} className="h-[12cqw] w-auto" />
          ) : kind === "investment" ? (
            <Sprite rows={CHART} palette={{ W: ink }} className="h-[10cqw] w-auto" />
          ) : (
            <>
              <Sprite rows={CHIP} palette={CHIP_COLORS} className="h-[8cqw] w-auto" />
              <Sprite rows={WAVES} palette={{ W: ink }} className="h-[6cqw] w-auto opacity-80" />
            </>
          )}
          {account.mask && (
            <span
              className="font-display ml-auto text-[4.2cqw] tracking-widest"
              style={{ textShadow: `2px 2px 0 ${inkShadow}` }}
              aria-label={t("card.endingIn", { mask: account.mask })}
            >
              •••• {account.mask}
            </span>
          )}
        </div>

        <div className="flex items-end justify-between gap-2">
          <span className="min-w-0 truncate text-sm leading-tight" style={{ textShadow: `2px 2px 0 ${inkShadow}` }}>
            {/* Avoid "Bancolombia … Bancolombia": show the type when the name is the bank. */}
            {account.name.trim().toLowerCase() === issuer.trim().toLowerCase()
              ? tAccountType(account.type)
              : account.name}
          </span>
          <span
            className="font-display shrink-0 text-[5cqw] tabular-nums"
            style={{ textShadow: `2px 2px 0 ${inkShadow}`, color: balance < 0 && !light ? "#ffd3cf" : undefined }}
          >
            {formatMoney(account.balance_current, account.currency)}
          </span>
        </div>
      </div>
    </div>
  );
}
