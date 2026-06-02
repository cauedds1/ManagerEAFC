import { useState, useEffect } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Localization from "expo-localization";
import { type Lang, isLang } from "@/lib/i18n";

const LANG_KEY = "fc_lang";

function detectDeviceLang(): Lang {
  const locales = Localization.getLocales();
  const code = locales[0]?.languageCode ?? "pt";
  if (isLang(code)) return code;
  return "pt";
}

export function useLang(): [Lang, (l: Lang) => void] {
  const [lang, setLangState] = useState<Lang>(detectDeviceLang);

  useEffect(() => {
    AsyncStorage.getItem(LANG_KEY).then((stored) => {
      if (isLang(stored)) setLangState(stored);
    });
  }, []);

  function setLang(l: Lang) {
    setLangState(l);
    AsyncStorage.setItem(LANG_KEY, l);
  }

  return [lang, setLang];
}
