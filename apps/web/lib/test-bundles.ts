// Bundles for unit tests, made from the content pipeline's fixture.
import bundle from "../../../packages/content-schema/fixtures/valid/expected-bundle.json";
import type { CountryBundle } from "./guide";

/** The fixture as `content:build` writes it: its ru translation has a stale and a missing key. */
export const fixture = bundle as unknown as CountryBundle;

/**
 * The fixture with its ru translation complete and current, and the glossary
 * explaining in Russian the terms given.
 */
export function completeRussian(glossary: Record<string, string> = {}): CountryBundle {
  const copy = structuredClone(fixture);
  const entry = copy.tasks["zz.sample-task"]!;
  const steps = entry.strings["ru"]!["steps"] as Record<string, Record<string, unknown>>;
  steps["done"]!["title"] = "RU Done";
  entry.translation["ru"] = { status: "machine", reviewed_by: [], stale: [], missing: [] };
  copy.glossary.explanations["ru"] = glossary;
  return copy;
}
