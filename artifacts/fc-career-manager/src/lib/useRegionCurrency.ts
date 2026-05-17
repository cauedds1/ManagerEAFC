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

function readCache(): { currency: RegionCurrency; fresh: boolean } | null {
  try {
    const ttl = Number(sessionStorage.getItem(STORAGE_TTL_KEY) ?? "0");
    const stored = sessionStorage.getItem(STORAGE_KEY) as RegionCurrency | null;
    if (stored && (stored === "brl" || stored === "eur" || stored === "usd")) {
      return { currency: stored, fresh: ttl > Date.now() };
    }
  } catch {}
  return null;
}

function writeCache(currency: RegionCurrency) {
  try {
    sessionStorage.setItem(STORAGE_KEY, currency);
    sessionStorage.setItem(STORAGE_TTL_KEY, String(Date.now() + TTL_MS));
  } catch {}
}

export function useRegionCurrency(lang: string): { currency: RegionCurrency; loading: boolean } {
  const [currency, setCurrency] = useState<RegionCurrency>(() => {
    // Use cached value for initial render only (prevents flash)
    const cached = readCache();
    if (cached) return cached.currency;
    return langFallback(lang);
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const cached = readCache();

    // If the cache is fresh AND it agrees with the lang fallback direction,
    // we trust it and skip the API call.  But if there is any mismatch
    // (e.g. cached "brl" but lang is now "de") we always refresh from the API
    // so users who switch language get the correct IP-based region.
    const langHint = langFallback(lang);
    const cacheMismatch = cached?.currency === "brl" && langHint !== "brl";

    if (cached?.fresh && !cacheMismatch) {
      setCurrency(cached.currency);
      setLoading(false);
      return;
    }

    fetch(`${API_BASE}/region/currency`)
      .then((r) => r.json())
      .then((data: { currency?: RegionCurrency }) => {
        if (cancelled) return;
        const c = data.currency ?? langFallback(lang);
        setCurrency(c);
        writeCache(c);
      })
      .catch(() => {
        if (!cancelled) {
          const fallback = langFallback(lang);
          setCurrency(fallback);
          writeCache(fallback);
        }
      })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  // Re-run whenever lang changes so switching PT→DE always gets a fresh lookup
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  return { currency, loading };
}

export function currencySymbol(currency: RegionCurrency): string {
  if (currency === "brl") return "R$";
  if (currency === "eur") return "€";
  return "$";
}
