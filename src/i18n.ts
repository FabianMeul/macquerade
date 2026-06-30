import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import fr from "./locales/fr.json";
import nl from "./locales/nl.json";
import es from "./locales/es.json";

// Register languages here. `en` is the source of truth (src/locales/en.json);
// to add one, import its file and add a `<key>: { translation: ... }` entry.
export const resources = {
  en: { translation: en },
  fr: { translation: fr },
  nl: { translation: nl },
  es: { translation: es },
} as const;

// Steam reports languages by short name ("english", "french", ...). Map the
// ones we ship; anything unmapped falls back to English.
const STEAM_LANG_TO_KEY: Record<string, keyof typeof resources> = {
  english: "en",
  french: "fr",
  dutch: "nl",
  spanish: "es",
  latam: "es",
};

i18n.use(initReactI18next).init({
  resources,
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false }, // React already escapes output
  returnNull: false,
});

/**
 * Best-effort: switch to the Deck's configured language. Safe to call
 * anywhere — outside Steam (e.g. the dev harness) `SteamClient` is undefined,
 * so we simply stay on English.
 */
export async function syncSteamLanguage(): Promise<void> {
  try {
    const sc = (globalThis as any).SteamClient;
    const steamLang: string | undefined =
      await sc?.Settings?.GetCurrentLanguage?.();
    const key = steamLang
      ? STEAM_LANG_TO_KEY[steamLang.toLowerCase()]
      : undefined;
    if (key && key !== i18n.language) {
      await i18n.changeLanguage(key);
    }
  } catch {
    // Ignore — the English fallback is already active.
  }
}

export default i18n;
