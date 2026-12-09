import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ButtonLink, Disclosure } from "@helpino/ui";
import { GuideNotices, LabelledText, StepList } from "@/components/guide-parts";
import { SiteHeader } from "@/components/site-header";
import { guidePath, stepPath } from "@/lib/guide";
import { loadGuide, stepParams } from "@/lib/load-guide";
import { stepFilePath } from "@/lib/markdown";

type Params = PageProps<"/[locale]/[country]/[task]/[step]">["params"];

export const dynamicParams = false;

export const generateStaticParams = stepParams;

async function load(params: Params) {
  const resolved = await params;
  const { locale, guide } = loadGuide(resolved.locale, resolved.country, resolved.task);
  const index = guide.steps.findIndex((s) => s.id === resolved.step);
  const step = guide.steps[index];
  if (!step) notFound();
  return { locale, guide, step, index };
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { guide, step } = await load(params);
  return {
    title: `${step.title} · ${guide.title}`,
    alternates: { types: { "text/markdown": stepFilePath(guide, step.id, guide.lang) } },
  };
}

export default async function GuideStep({ params }: { params: Params }) {
  const { locale, guide, step, index } = await load(params);
  const t = await getTranslations({ locale, namespace: "guide" });
  const previous = guide.steps[index - 1];
  const next = guide.steps[index + 1];
  const lang = guide.lang;
  return (
    <>
      <SiteHeader locale={locale} pathFor={(l) => stepPath(l, guide, step.id)} />
      <div className="guide-layout">
        <aside className="guide-aside" aria-labelledby="aside-title">
          <p className="aside-title" id="aside-title">
            <a href={guidePath(locale, guide)} lang={lang}>
              {guide.title}
            </a>
          </p>
          <div className="aside-overview">
            <p lang={lang}>{guide.summary}</p>
            <p className="muted">{t("minutes", { minutes: guide.minutes })}</p>
          </div>
          <nav aria-label={t("steps")}>
            <StepList locale={locale} guide={guide} current={step.id} />
          </nav>
        </aside>

        <main id="content" className="step" tabIndex={-1}>
          <p className="step-meta">
            <a className="step-guide" href={guidePath(locale, guide)} lang={lang}>
              {guide.title}
            </a>
            <span className="step-progress">
              {t("stepOf", { current: step.number, total: guide.steps.length })}
            </span>
          </p>
          <h1 lang={lang}>{step.title}</h1>
          <GuideNotices locale={locale} guide={guide} />

          <div className="step-grid">
            <div className="step-text">
              <p className="step-body" lang={lang}>
                <LabelledText text={step.body} step={step} />
              </p>
              {step.url && (
                <p>
                  <ButtonLink href={step.url} target="_blank" rel="noopener noreferrer">
                    {t("openPortal", { portal: guide.portal.name })}
                    <span className="visually-hidden"> {t("newTab")}</span>
                    <span aria-hidden="true">↗</span>
                  </ButtonLink>
                </p>
              )}
              {step.checkpoint && (
                <section className="checkpoint" aria-labelledby="checkpoint">
                  <h2 id="checkpoint">{t("checkpoint")}</h2>
                  <p lang={lang}>
                    <LabelledText text={step.checkpoint} step={step} />
                  </p>
                </section>
              )}
            </div>

            {step.screenshot && (
              <figure className="step-shot">
                {/* Content media are small SVGs served as they are: nothing for next/image to do. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={step.screenshot.src}
                  alt={t("screenshot", { page: step.screenshot.page })}
                  width={640}
                  height={400}
                />
                <figcaption>
                  <span lang="en">{step.screenshot.capture}</span>
                  {step.screenshot.placeholder && (
                    <span className="muted"> {t("placeholder")}</span>
                  )}
                </figcaption>
              </figure>
            )}

            <div className="step-extra">
              {step.branches.length > 0 && (
                <section aria-labelledby="branches">
                  <h2 id="branches">{t("somethingDifferent")}</h2>
                  {step.branches.map((branch) => (
                    <Disclosure key={branch.id} summary={<span lang={lang}>{branch.label}</span>}>
                      <p lang={lang}>{branch.body}</p>
                    </Disclosure>
                  ))}
                </section>
              )}
              {step.glossary.length > 0 && (
                <section aria-labelledby="words">
                  <h2 id="words">{t("words")}</h2>
                  <dl className="glossary">
                    {step.glossary.map((word) => (
                      <div key={word.id}>
                        <dt lang="pt-PT">{word.term}</dt>
                        <dd lang={word.lang}>{word.explanation}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </div>
          </div>

          <nav className="step-nav" aria-label={t("stepNavigation")}>
            <ButtonLink
              variant="secondary"
              href={previous ? stepPath(locale, guide, previous.id) : guidePath(locale, guide)}
              rel={previous ? "prev" : undefined}
            >
              <span aria-hidden="true">←</span> {t("back")}
            </ButtonLink>
            {next ? (
              <ButtonLink href={stepPath(locale, guide, next.id)} rel="next">
                {t("next")} <span aria-hidden="true">→</span>
              </ButtonLink>
            ) : (
              <ButtonLink href={guidePath(locale, guide)}>{t("finish")}</ButtonLink>
            )}
          </nav>
          <p className="all-steps">
            <a href={guidePath(locale, guide)}>{t("allSteps")}</a>
          </p>
        </main>
      </div>
    </>
  );
}
