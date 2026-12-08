import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@helpino/ui";
import type { Locale } from "@/i18n/locales";
import { SiteHeader } from "./site-header";

/** A short page with a title, a sentence and the way home: not found, offline. */
export async function MessagePage({
  locale,
  namespace,
  path,
}: {
  locale: Locale;
  namespace: "notFound" | "offline";
  path: string;
}) {
  const t = await getTranslations({ locale, namespace });
  return (
    <>
      <SiteHeader locale={locale} path={path} />
      <main id="content" className="message" tabIndex={-1}>
        <h1>{t("title")}</h1>
        <p>{t("body")}</p>
        <p>
          <ButtonLink href={`/${locale}`}>{t("back")}</ButtonLink>
        </p>
      </main>
    </>
  );
}
