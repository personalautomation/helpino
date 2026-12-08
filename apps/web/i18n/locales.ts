// Locales of the interface. Browser-safe: the proxy, pages and client components use it.
import {
  isPilotLocale,
  PILOT_LOCALES,
  SOURCE_LOCALE,
  type PilotLocale,
} from "@helpino/content-schema";

export const LOCALES = PILOT_LOCALES;
export type Locale = PilotLocale;
export const DEFAULT_LOCALE: Locale = SOURCE_LOCALE;
export const isLocale = isPilotLocale;

/** next-intl's cookie name. It holds the chosen locale code and nothing else. */
export const LOCALE_COOKIE = "NEXT_LOCALE";
/** A year: the choice outlives the session, so the installed app opens in it. */
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Each locale's name in its own language, for the language switcher. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  "pt-PT": "Português (Portugal)",
  "pt-BR": "Português (Brasil)",
  ru: "Русский",
  uk: "Українська",
};

/** A bare language tag goes to this locale; the others need their region to be told apart. */
const BY_LANGUAGE: Record<string, Locale> = { en: "en", pt: "pt-PT", ru: "ru", uk: "uk" };

/** Scripts written right to left, by language. None is a pilot locale yet. */
const RTL_LANGUAGES = new Set(["ar", "he", "fa", "ur", "ps", "sd", "yi", "dv", "ckb"]);

/** The locale a tag such as `pt`, `pt-br` or `en-GB` stands for, if any. */
export function matchLocale(tag: string): Locale | undefined {
  const trimmed = tag.trim();
  const exact = LOCALES.find((locale) => locale.toLowerCase() === trimmed.toLowerCase());
  if (exact) return exact;
  const language = trimmed.split("-")[0]?.toLowerCase() ?? "";
  return BY_LANGUAGE[language];
}

/**
 * The locale `/` opens: the one the visitor chose (cookie) if it is still
 * offered, else the first of the browser's languages (by `q`) that we have,
 * else English.
 */
export function negotiateLocale(acceptLanguage: string | null, chosen?: string): Locale {
  if (chosen && isLocale(chosen)) return chosen;
  const wanted = (acceptLanguage ?? "")
    .split(",")
    .map((part, order) => {
      const [tag = "", ...params] = part.split(";");
      const q = params.map((p) => p.trim()).find((p) => p.startsWith("q="));
      return { tag: tag.trim(), q: q ? Number(q.slice(2)) : 1, order };
    })
    .filter(({ tag, q }) => tag !== "" && tag !== "*" && q > 0)
    .sort((a, b) => b.q - a.q || a.order - b.order);
  for (const { tag } of wanted) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/** Text direction of a locale, so a right-to-left locale works the day it is added. */
export function localeDir(locale: string): "ltr" | "rtl" {
  const language = locale.split("-")[0]?.toLowerCase() ?? "";
  return RTL_LANGUAGES.has(language) ? "rtl" : "ltr";
}
