import { cache } from "react";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { isLocale, LOCALES, type Locale } from "@/i18n/locales";
import { allGuides, countryBundle } from "./content";
import { guideView, type GuideView } from "./guide";

/** The locale a page's URL names, set for next-intl's static rendering; not found otherwise. */
export function pageLocale(locale: string): Locale {
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  return locale;
}

/**
 * The guide a page's URL names, read for its locale; not found otherwise.
 * Cached per render: the page and its metadata both ask.
 */
export const loadGuide = cache(
  // Plain strings, not the params object: cache() compares arguments by identity.
  (rawLocale: string, country: string, task: string): { locale: Locale; guide: GuideView } => {
    const locale = pageLocale(rawLocale);
    const bundle = countryBundle(country);
    const guide = bundle && guideView(bundle, task, locale);
    if (!guide) notFound();
    return { locale, guide };
  },
);

/** Every guide in every locale, as page params. */
export function guideParams() {
  const guides = allGuides();
  return LOCALES.flatMap((locale) => guides.map((guide) => ({ locale, ...guide })));
}

/** Every step of every guide in every locale, as page params. */
export function stepParams() {
  return guideParams().flatMap((params) => {
    const bundle = countryBundle(params.country);
    const steps = bundle?.tasks[`${params.country}.${params.task}`]?.instruction.steps ?? [];
    return steps.map((step) => ({ ...params, step: step.id }));
  });
}
