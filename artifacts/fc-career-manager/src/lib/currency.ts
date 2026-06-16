export type AppCurrency = "eur" | "usd" | "gbp";

export const CURRENCY_PREF_KEY = "fc_currency_pref";
export const CURRENCY_EVENT = "fc-currency-change";

const EUR_TO: Record<AppCurrency, number> = { eur: 1, usd: 1.08, gbp: 0.85 };

export function currencySymbol(c: AppCurrency): string {
  if (c === "usd") return "$";
  if (c === "gbp") return "£";
  return "€";
}

export function getCurrencyPref(): AppCurrency {
  try {
    const v = localStorage.getItem(CURRENCY_PREF_KEY);
    if (v === "eur" || v === "usd" || v === "gbp") return v;
  } catch {}
  return "eur";
}

export function setCurrencyPref(c: AppCurrency): void {
  try {
    localStorage.setItem(CURRENCY_PREF_KEY, c);
    window.dispatchEvent(new Event(CURRENCY_EVENT));
  } catch {}
}

export function convertFromEur(valueEur: number, c: AppCurrency): number {
  return valueEur * EUR_TO[c];
}

export function formatCurrency(valueEur: number, c: AppCurrency, opts?: { unit?: "k" | "M" | "auto"; locale?: string }): string {
  const v = convertFromEur(valueEur, c);
  const sym = currencySymbol(c);
  const locale = opts?.locale ?? "en-US";
  const unit = opts?.unit ?? "auto";
  const fmt = (n: number, dec = 1) => n.toLocaleString(locale, { maximumFractionDigits: dec });
  if (unit === "M") return `${sym}${fmt(v / 1_000_000)}M`;
  if (unit === "k") return `${sym}${fmt(v / 1_000, 0)}k`;
  if (Math.abs(v) >= 1_000_000) return `${sym}${fmt(v / 1_000_000)}M`;
  if (Math.abs(v) >= 1_000) return `${sym}${fmt(v / 1_000, 0)}k`;
  return `${sym}${fmt(v, 0)}`;
}
