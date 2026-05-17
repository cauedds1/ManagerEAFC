import { useState, useEffect } from "react";

export type RegionCurrency = "brl" | "eur" | "usd";

const STORAGE_KEY = "fc_region_currency";
const STORAGE_TTL_KEY = "fc_region_currency_ttl";
const TTL_MS = 60 * 60 * 1000; // 1 hour

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "/api";

function langFallback(lang: string): RegionCurrency {
  if (lang === "pt") return "brl";
  if (lang === "de") return "eur";
  return "usd";
}

export function useRegionCurrency(lang: string): { currency: RegionCurrency; loading: boolean } {
  const [currency, setCurrency] = useState<RegionCurrency>(() => {
    try {
      const ttl = Number(sessionStorage.getItem(STORAGE_TTL_KEY) ?? "0");
      if (ttl > Date.now()) {
        const stored = sessionStorage.getItem(STORAGE_KEY) as RegionCurrency | null;
        if (stored) return stored;
      }
    } catch {}
    return langFallback(lang);
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    // If cached and fresh, skip the fetch
    try {
      const ttl = Number(sessionStorage.getItem(STORAGE_TTL_KEY) ?? "0");
      if (ttl > Date.now()) {
        const stored = sessionStorage.getItem(STORAGE_KEY) as RegionCurrency | null;
        if (stored) { setLoading(false); return; }
      }
    } catch {}

    fetch(`${API_BASE}/region/currency`)
      .then((r) => r.json())
      .then((data: { currency?: RegionCurrency }) => {
        if (cancelled) return;
        const c = data.currency ?? langFallback(lang);
        setCurrency(c);
        try {
          sessionStorage.setItem(STORAGE_KEY, c);
          sessionStorage.setItem(STORAGE_TTL_KEY, String(Date.now() + TTL_MS));
        } catch {}
      })
      .catch(() => {
        if (!cancelled) setCurrency(langFallback(lang));
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, []);

  return { currency, loading };
}

export function currencySymbol(currency: RegionCurrency): string {
  if (currency === "brl") return "R$";
  if (currency === "eur") return "€";
  return "$";
}
