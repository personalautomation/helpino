import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isLocale, LOCALES, type Locale } from "@/i18n/locales";
import { allGuides, countryBundle } from "./content";
import { guideView, type GuideView } from "./guide";

/** The guide a page's URL names, read for its locale; not found otherwise. */
export function loadGuide(params: { locale: string; country: string; task: string }): {
  locale: Locale;
  guide: GuideView;
} {
  if (!isLocale(params.locale)) notFound();
  const bundle = countryBundle(params.country);
  const guide = bundle && guideView(bundle, params.task, params.locale);
  if (!guide) notFound();
  setRequestLocale(params.locale);
  return { locale: params.locale, guide };
}

/** Every guide in every locale, as page params. */
export function guideParams() {
  return LOCALES.flatMap((locale) => allGuides().map((guide) => ({ locale, ...guide })));
}

/** Every step of every guide in every locale, as page params. */
export function stepParams() {
  return guideParams().flatMap((params) => {
    const bundle = countryBundle(params.country);
    const steps = bundle ? (guideView(bundle, params.task, params.locale)?.steps ?? []) : [];
    return steps.map((step) => ({ ...params, step: step.id }));
  });
}
