import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Content, CountryContent, Loaded } from "./load.ts";
import { SOURCE_LOCALE } from "./index.ts";
import { classifyTranslation, META_KEYS } from "./strings.ts";
import type { InstructionFile, StringsFile, TranslationMeta } from "./types.ts";

/** Where `content:build` writes the bundles, relative to the repository root. Not committed. */
export const BUILD_DIR = "build/content";

/**
 * One country's content as the app reads it (M3). Built only from content
 * that passed `content:check`. Media paths are relative to `content/`.
 */
export function buildCountryBundle(country: CountryContent): Record<string, unknown> {
  const data = <T>(loaded: Loaded<T> | undefined): T | undefined =>
    loaded?.valid ? loaded.file.data : undefined;
  const countryFile = data(country.country);
  const glossary = data(country.glossary);

  const tasks: Record<string, unknown> = {};
  for (const task of country.tasks) {
    const taskFile = data(task.task);
    const instruction = data(task.instruction);
    const localized = localize(task.strings);
    if (!taskFile || !instruction || !localized) continue;
    const { strings, translation } = localized;
    tasks[taskFile.id] = {
      task: taskFile,
      instruction: withMediaPaths(instruction, task.dir),
      strings,
      translation,
    };
  }

  const events: Record<string, unknown> = {};
  for (const [id, loaded] of country.events) {
    const event = data(loaded);
    if (!event) continue;
    const strings: Record<string, unknown> = {};
    for (const [locale, file] of country.eventStrings) {
      const text = data(file)?.[id];
      if (text !== undefined) strings[locale] = text;
    }
    events[id] = { fields: event.fields, strings };
  }

  const explanations: Record<string, StringsFile> = {};
  for (const [locale, loaded] of country.glossaryStrings) {
    const text = data(loaded);
    if (text) explanations[locale] = withoutMeta(text);
  }

  // By tax year, then id: each year holds its own version of a rule.
  const rules: Record<string, Record<string, unknown>> = {};
  for (const loaded of country.rules) {
    const rule = data(loaded);
    if (rule) (rules[rule.tax_year] ??= {})[rule.id] = rule;
  }
  // Alert texts and their translation state by tax year, then locale, as for tasks: replay
  // names an alert by rule id and alert id.
  const ruleStrings: Record<string, Record<string, StringsFile>> = {};
  const ruleTranslation: Record<string, Record<string, unknown>> = {};
  for (const [year, locales] of country.ruleStrings) {
    const localized = localize(locales);
    if (!localized) continue;
    ruleStrings[year] = localized.strings;
    ruleTranslation[year] = localized.translation;
  }

  return {
    schema_version: countryFile?.schema_version,
    country: countryFile,
    glossary: { sources: glossary?.sources ?? [], terms: glossary?.terms ?? {}, explanations },
    events,
    tasks,
    rules,
    rule_strings: ruleStrings,
    rule_translation: ruleTranslation,
  };
}

/** Deterministic JSON: object keys sorted, arrays kept in order, no timestamps. */
export function stableJson(value: unknown): string {
  return `${JSON.stringify(sortKeys(value), null, 2)}\n`;
}

/** Writes `build/content/<country>.json` for every country. Returns the paths written. */
export function writeBundles(content: Content): string[] {
  const dir = join(content.root, BUILD_DIR);
  mkdirSync(dir, { recursive: true });
  return content.countries.map((country) => {
    const path = `${BUILD_DIR}/${country.id}.json`;
    writeFileSync(join(content.root, path), stableJson(buildCountryBundle(country)));
    return path;
  });
}

/**
 * Every locale's texts without metadata, and each translation's state against English: its
 * `status`, `reviewed_by`, and the keys that are `stale` or `missing`, for the app's fallback.
 * Undefined when there is no valid English.
 */
function localize(
  locales: Map<string, Loaded<StringsFile>>,
): { strings: Record<string, StringsFile>; translation: Record<string, unknown> } | undefined {
  const text = (locale: string) => {
    const loaded = locales.get(locale);
    return loaded?.valid ? loaded.file.data : undefined;
  };
  const english = text(SOURCE_LOCALE);
  if (!english) return undefined;
  const strings: Record<string, StringsFile> = {};
  const translation: Record<string, unknown> = {};
  for (const locale of locales.keys()) {
    const translated = text(locale);
    if (!translated) continue;
    strings[locale] = withoutMeta(translated);
    if (locale === SOURCE_LOCALE) continue;
    const meta = translated["_meta"] as TranslationMeta | undefined;
    const state = classifyTranslation(english, translated);
    translation[locale] = {
      status: meta?.status ?? "machine",
      reviewed_by: meta?.reviewed_by ?? [],
      stale: state.stale,
      missing: state.missing,
    };
  }
  return { strings, translation };
}

function withoutMeta(strings: StringsFile): StringsFile {
  return Object.fromEntries(Object.entries(strings).filter(([key]) => !META_KEYS.has(key)));
}

/** Screenshot files become relative to `content/` (`pt/tasks/fatura-recibo/media/step-01.svg`). */
function withMediaPaths(instruction: InstructionFile, taskDir: string): InstructionFile {
  const base = taskDir.replace(/^content\//, "");
  return {
    ...instruction,
    steps: instruction.steps.map((step) =>
      step.screenshot
        ? { ...step, screenshot: { ...step.screenshot, file: `${base}/${step.screenshot.file}` } }
        : step,
    ),
  };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}
