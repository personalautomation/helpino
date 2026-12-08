import { getTranslations } from "next-intl/server";
import { SiteHeader } from "@/components/site-header";
import { allGuideViews } from "@/lib/content";
import { guidePath } from "@/lib/guide";
import { pageLocale } from "@/lib/load-guide";

export default async function Landing({ params }: PageProps<"/[locale]">) {
  const locale = pageLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "landing" });
  const tGuide = await getTranslations({ locale, namespace: "guide" });
  const guides = allGuideViews(locale);
  return (
    <>
      <SiteHeader locale={locale} pathFor={(l) => `/${l}`} />
      <main id="content" className="landing" tabIndex={-1}>
        <h1 className="slogan">{t("slogan")}</h1>
        <p className="product-line">{t("productLine")}</p>
        <p>{t("intro")}</p>
        <section aria-labelledby="guides">
          <h2 id="guides">{t("guidesHeading")}</h2>
          <ul className="guide-cards">
            {guides.map((guide) => (
              <li key={`${guide.country}/${guide.slug}`} className="guide-card">
                <a href={guidePath(locale, guide)} lang={guide.lang}>
                  {guide.title}
                </a>
                <p lang={guide.lang}>{guide.summary}</p>
                <p className="muted">{tGuide("minutes", { minutes: guide.minutes })}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
