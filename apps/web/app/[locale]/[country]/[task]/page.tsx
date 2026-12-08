import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ButtonLink } from "@helpino/ui";
import { GuideNotices, StepList, stepPath } from "@/components/guide-parts";
import { SiteHeader } from "@/components/site-header";
import { guideParams, loadGuide } from "@/lib/load-guide";

export const dynamicParams = false;
export const generateStaticParams = guideParams;

export async function generateMetadata({
  params,
}: PageProps<"/[locale]/[country]/[task]">): Promise<Metadata> {
  const { guide } = loadGuide(await params);
  return { title: guide.title, description: guide.summary };
}

export default async function GuideOverview({ params }: PageProps<"/[locale]/[country]/[task]">) {
  const { locale, guide } = loadGuide(await params);
  const t = await getTranslations({ locale, namespace: "guide" });
  const first = guide.steps[0];
  return (
    <>
      <SiteHeader locale={locale} path={`/${guide.country}/${guide.slug}`} />
      <main id="content" className="overview" tabIndex={-1}>
        <h1 lang={guide.lang}>{guide.title}</h1>
        <GuideNotices locale={locale} guide={guide} />
        <p className="lead" lang={guide.lang}>
          {guide.summary}
        </p>
        <p lang={guide.lang}>{guide.description}</p>
        <p className="muted">{t("minutes", { minutes: guide.minutes })}</p>
        {guide.beforeYouStart.length > 0 && (
          <section aria-labelledby="before">
            <h2 id="before">{t("beforeYouStart")}</h2>
            <ul className="checklist" lang={guide.lang}>
              {guide.beforeYouStart.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>
        )}
        {first && (
          <p>
            <ButtonLink href={stepPath(locale, guide, first)}>{t("start")}</ButtonLink>
          </p>
        )}
        <section aria-labelledby="steps">
          <h2 id="steps">{t("steps")}</h2>
          <StepList locale={locale} guide={guide} />
        </section>
      </main>
    </>
  );
}
