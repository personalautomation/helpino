"use client";

import {
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
} from "@/i18n/locales";

/**
 * Kept outside the component: the React Compiler's rules refuse a write to a
 * global (`document.cookie`) inside one, even from an event handler.
 */
function rememberLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

/**
 * Plain links to the same page in each locale, so it works without JavaScript;
 * with it, the choice is also remembered for `/` and the installed app.
 */
export function LanguageSwitcher({
  current,
  label,
  paths,
}: {
  current: Locale;
  label: string;
  /** The current page's path in each locale. */
  paths: Record<Locale, string>;
}) {
  return (
    <details className="switcher">
      <summary>
        <span aria-hidden="true" className="switcher-icon">
          文A
        </span>
        <span className="visually-hidden">{label} </span>
        {LOCALE_NAMES[current]}
      </summary>
      <ul>
        {LOCALES.map((locale) => (
          <li key={locale}>
            <a
              href={paths[locale]}
              hrefLang={locale}
              lang={locale}
              aria-current={locale === current ? "true" : undefined}
              onClick={() => rememberLocale(locale)}
              // A middle click opens the language in a new tab: remember it too. Not any
              // other button: a right click only opens the menu (copy link, private window).
              onAuxClick={(event) => {
                if (event.button === 1) rememberLocale(locale);
              }}
            >
              {LOCALE_NAMES[locale]}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}
