import { getTranslations, setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/site-header";
import type { Locale } from "@/i18n/locales";
import { countryBundles } from "@/lib/content";
import { guideView, taskSlug } from "@/lib/guide";

export default async function Landing({ params }: PageProps<"/[locale]">) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "landing" });
  const guides = countryBundles().flatMap((bundle) =>
    Object.keys(bundle.tasks).flatMap((id) => guideView(bundle, taskSlug(id), locale) ?? []),
  );
  return (
    <>
      <SiteHeader locale={locale} path="" />
      <main id="content" className="landing" tabIndex={-1}>
        <h1 className="slogan">{t("slogan")}</h1>
        <p className="product-line">{t("productLine")}</p>
        <p>{t("intro")}</p>
        <section aria-labelledby="guides">
          <h2 id="guides">{t("guidesHeading")}</h2>
          <ul className="guide-cards">
            {guides.map((guide) => (
              <li key={`${guide.country}/${guide.slug}`} className="guide-card">
                <a href={`/${locale}/${guide.country}/${guide.slug}`} lang={guide.lang}>
                  {guide.title}
                </a>
                <p lang={guide.lang}>{guide.summary}</p>
                <p className="muted">{t("minutes", { minutes: guide.minutes })}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
