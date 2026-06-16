import { useState, useEffect } from "react";
import { type AppCurrency, getCurrencyPref, CURRENCY_EVENT } from "@/lib/currency";

export function useCurrency(): AppCurrency {
  const [currency, setCurrency] = useState<AppCurrency>(getCurrencyPref);
  useEffect(() => {
    const handler = () => setCurrency(getCurrencyPref());
    window.addEventListener(CURRENCY_EVENT, handler);
    return () => window.removeEventListener(CURRENCY_EVENT, handler);
  }, []);
  return currency;
}
