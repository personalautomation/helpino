import { getTranslations } from "next-intl/server";
import { LOCALES, type Locale } from "@/i18n/locales";
import { LanguageSwitcher } from "./language-switcher";

/** The Helpino mark and name, linking home; the hidden suffix says where the link goes. */
export function Brand({ href, homeSuffix }: { href: string; homeSuffix: string }) {
  return (
    <a className="brand" href={href}>
      <span className="brand-mark" aria-hidden="true">
        H
      </span>
      Helpino<span className="visually-hidden">{homeSuffix}</span>
    </a>
  );
}

/**
 * Header of every page. `pathFor` gives this page's path in a locale, so the
 * switcher opens the same page in another locale.
 */
export async function SiteHeader({
  locale,
  pathFor,
}: {
  locale: Locale;
  pathFor: (locale: Locale) => string;
}) {
  const t = await getTranslations({ locale, namespace: "common" });
  const paths = Object.fromEntries(LOCALES.map((l) => [l, pathFor(l)])) as Record<Locale, string>;
  return (
    <header className="site-header">
      <Brand href={`/${locale}`} homeSuffix={t("homeSuffix")} />
      <LanguageSwitcher current={locale} label={t("language")} paths={paths} />
    </header>
  );
}
