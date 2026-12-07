// Browser-safe entry: the app imports it. The Node-only content pipeline is
// `@helpino/content-schema/pipeline`; keep this file free of relative imports,
// which the app's TypeScript settings cannot follow.

/** English is the source language of all content (decision C1). */
export const SOURCE_LOCALE = "en";

/** Locales of the pilot (decision C7), source first. */
export const PILOT_LOCALES = ["en", "pt-PT", "pt-BR", "ru", "uk"] as const;

export type PilotLocale = (typeof PILOT_LOCALES)[number];

export function isPilotLocale(value: string): value is PilotLocale {
  return (PILOT_LOCALES as readonly string[]).includes(value);
}
