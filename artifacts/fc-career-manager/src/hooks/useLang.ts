import { useState, useEffect, useCallback } from "react";
import type { Lang } from "@/lib/i18n";
import { isLang } from "@/lib/i18n";
import { getEffectiveToken } from "@/lib/authToken";

export type { Lang };

const LANG_KEY = "fc_lang";

/** Resolves the UI language the same way the hook does: stored choice first,
 *  then the browser locale. Exported because non-component code (seeded board
 *  content, AI prompts) used to read localStorage directly and default to
 *  "pt", so users who never switched by hand got Portuguese content. */
export function detectLang(): Lang {
  try {
    const s = localStorage.getItem(LANG_KEY);
    if (isLang(s)) return s;
    if (navigator.language?.startsWith("de")) return "de";
    if (navigator.language?.startsWith("es")) return "es";
    return navigator.language?.startsWith("pt") ? "pt" : "en";
  } catch {
    return "pt";
  }
}

let _syncInFlight = false;

export async function syncLangToServer(lang: Lang): Promise<void> {
  if (_syncInFlight) return;
  const token = getEffectiveToken();
  if (!token) return;
  _syncInFlight = true;
  try {
    await fetch("/api/auth/lang", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ lang }),
    });
  } catch {
  } finally {
    _syncInFlight = false;
  }
}

export function applyLangFromServer(lang: string | null | undefined): void {
  if (!isLang(lang)) return;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {}
  window.dispatchEvent(new StorageEvent("storage", { key: LANG_KEY, newValue: lang }));
}

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLangState] = useState<Lang>(detectLang);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
    window.dispatchEvent(new StorageEvent("storage", { key: LANG_KEY, newValue: l }));
    void syncLangToServer(l);
  }, []);

  useEffect(() => {
    const handler = (e: StorageEvent) => {
      if (e.key === LANG_KEY) {
        const v = e.newValue;
        if (isLang(v)) setLangState(v);
      }
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  }, []);

  return [lang, setLang];
}
