import { getTranslations } from "next-intl/server";
import { LOCALES, type Locale } from "@/i18n/locales";
import { LanguageSwitcher } from "./language-switcher";

/**
 * Header of every page. `path` is the page's path after the locale (`""` for
 * the landing page), so the switcher opens the same page in another locale.
 */
export async function SiteHeader({ locale, path }: { locale: Locale; path: string }) {
  const t = await getTranslations({ locale, namespace: "common" });
  const paths = Object.fromEntries(LOCALES.map((l) => [l, `/${l}${path}`])) as Record<
    Locale,
    string
  >;
  return (
    <header className="site-header">
      <a className="brand" href={`/${locale}`}>
        <span className="brand-mark" aria-hidden="true">
          H
        </span>
        Helpino<span className="visually-hidden">{t("homeSuffix")}</span>
      </a>
      <LanguageSwitcher current={locale} label={t("language")} paths={paths} />
    </header>
  );
}
