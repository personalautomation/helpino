// The guide as pages and markdown show it: a country bundle (content pipeline,
// docs/instruction-format.md §6) read for one interface locale. Pure: no file
// system, so unit tests feed it any bundle.
import { SOURCE_LOCALE } from "@helpino/content-schema";
import type {
  CountryFile,
  GlossaryFile,
  InstructionFile,
  StepKind,
  StringsFile,
  TaskFile,
} from "@helpino/content-schema/pipeline";

/** A translation's state against English (docs/instruction-format.md §4), as the bundle records it. */
export interface TranslationState {
  status: "machine" | "reviewed";
  reviewed_by: string[];
  /** Keys (`steps.log-in.title`) whose English text changed since they were translated. */
  stale: string[];
  /** Keys not translated at all. */
  missing: string[];
}

export interface TaskBundle {
  task: TaskFile;
  instruction: InstructionFile;
  strings: Record<string, StringsFile>;
  /** Per translated locale (never English). */
  translation: Record<string, TranslationState>;
}

/** The parts of `buildCountryBundle`'s output the guide pages read. */
export interface CountryBundle {
  country: CountryFile;
  glossary: { terms: GlossaryFile["terms"]; explanations: Record<string, StringsFile> };
  tasks: Record<string, TaskBundle>;
}

export interface StepView {
  id: string;
  /** 1-based position in the guide. */
  number: number;
  kind: StepKind;
  title: string;
  /** May contain `{ui_label}`: the portal's Portuguese label goes there, with its translation. */
  body: string;
  checkpoint?: string;
  /** The portal's own label, in Portuguese, as on the screen. */
  labelPt?: string;
  /** Its translation into the guide's language. */
  label?: string;
  /** Where a `navigate` step sends the person. */
  url?: string;
  screenshot?: { src: string; page: string; capture: string; placeholder: boolean };
  /** `lang`: the explanation's language, English where the guide's language has none for the term. */
  glossary: { id: string; term: string; explanation: string; lang: string }[];
  branches: { id: string; label: string; body: string }[];
}

export interface GuideView {
  country: string;
  /** The task's folder name, used in URLs. */
  slug: string;
  /** Language the guide text is shown in. */
  lang: string;
  /**
   * False when the interface locale has no complete, current translation, so the
   * whole guide is shown in English instead.
   */
  translated: boolean;
  /** Not yet checked against official sources. */
  draft: boolean;
  title: string;
  summary: string;
  description: string;
  minutes: number;
  portal: { name: string; url: string };
  beforeYouStart: string[];
  steps: StepView[];
}

/** URL slug of a task id: `pt.fatura-recibo` → `fatura-recibo`. */
export function taskSlug(taskId: string): string {
  return taskId.slice(taskId.indexOf(".") + 1);
}

type GuideRef = Pick<GuideView, "country" | "slug">;

/** Path of a guide's overview page. */
export function guidePath(locale: string, guide: GuideRef): string {
  return `/${locale}/${guide.country}/${guide.slug}`;
}

/** Path of a step's page. */
export function stepPath(locale: string, guide: GuideRef, step: string): string {
  return `${guidePath(locale, guide)}/${step}`;
}

function taskEntry(bundle: CountryBundle, slug: string): TaskBundle | undefined {
  return bundle.tasks[`${bundle.country.id}.${slug}`];
}

/** Reads a string at a path in nested strings; undefined when absent. */
function textAt(strings: StringsFile | undefined, path: string[]): string | undefined {
  let node: unknown = strings;
  for (const key of path) {
    if (!node || typeof node !== "object") return undefined;
    node = (node as Record<string, unknown>)[key];
  }
  return typeof node === "string" ? node : undefined;
}

/**
 * Whether a guide's translation into `locale` can be shown: the bundle has one
 * (M7) and reports no stale or missing key. A partial or outdated translation is
 * not mixed with English: every text of a page carries one language, and an old
 * instruction never passes for a current one.
 */
function hasCompleteTranslation(entry: TaskBundle, locale: string): boolean {
  if (locale === SOURCE_LOCALE || !entry.strings[locale]) return false;
  const state = entry.translation[locale];
  return state !== undefined && state.stale.length === 0 && state.missing.length === 0;
}

/**
 * The guide for an interface locale: wholly in the locale's translation when it
 * is complete and current, wholly in English otherwise (`translated: false`).
 */
export function guideView(
  bundle: CountryBundle,
  slug: string,
  locale: string,
): GuideView | undefined {
  const entry = taskEntry(bundle, slug);
  if (!entry) return undefined;
  const { task, instruction, strings } = entry;
  const lang = hasCompleteTranslation(entry, locale) ? locale : SOURCE_LOCALE;
  const source = strings[lang];
  const text = (...path: string[]) => textAt(source, path);
  const required = (...path: string[]) => text(...path) ?? "";

  // Glossary translations carry no stale/missing state in the bundle; a term the
  // guide's language does not explain is explained in English, marked as such.
  const explanations = bundle.glossary.explanations;
  const explain = (id: string): { explanation: string; lang: string } => {
    const own = textAt(explanations[lang], [id]);
    if (own !== undefined) return { explanation: own, lang };
    return { explanation: textAt(explanations[SOURCE_LOCALE], [id]) ?? "", lang: SOURCE_LOCALE };
  };

  const portal = bundle.country.portals[instruction.portal] ?? { name: "", url: "" };

  return {
    country: bundle.country.id,
    slug,
    lang,
    translated: lang === locale,
    draft: task.status === "unverified",
    title: required("task", "title"),
    summary: required("task", "summary"),
    description: required("task", "description"),
    minutes: instruction.estimated_minutes,
    portal,
    beforeYouStart: (instruction.before_you_start ?? []).map(({ id }) =>
      required("before_you_start", id),
    ),
    steps: instruction.steps.map((step, index) => {
      const at = (...path: string[]) => text("steps", step.id, ...path);
      const checkpoint = at("checkpoint");
      const label = at("ui_label");
      return {
        id: step.id,
        number: index + 1,
        kind: step.kind,
        title: at("title") ?? "",
        body: at("body") ?? "",
        ...(checkpoint !== undefined && { checkpoint }),
        ...(step.ui_label_pt !== undefined && { labelPt: step.ui_label_pt }),
        ...(label !== undefined && { label }),
        ...(step.kind === "navigate" && { url: step.url ?? portal.url }),
        ...(step.screenshot && {
          screenshot: {
            src: `/media/${step.screenshot.file}`,
            page: step.screenshot.page,
            capture: step.screenshot.capture,
            placeholder: step.screenshot.status === "placeholder",
          },
        }),
        glossary: (step.glossary ?? []).map((id) => ({
          id,
          term: bundle.glossary.terms[id]?.official ?? id,
          ...explain(id),
        })),
        branches: (step.branches ?? []).map(({ id }) => ({
          id,
          label: at("branches", id, "label") ?? "",
          body: at("branches", id, "body") ?? "",
        })),
      };
    }),
  };
}

/** Languages a guide is shown in: English and every complete, current translation. */
export function guideLanguages(bundle: CountryBundle, slug: string): string[] {
  const entry = taskEntry(bundle, slug);
  if (!entry) return [];
  return Object.keys(entry.strings)
    .filter((lang) => lang === SOURCE_LOCALE || hasCompleteTranslation(entry, lang))
    .sort();
}

/**
 * The translation shown next to a portal label, as `PortalLabel` (@helpino/ui)
 * shows it: none when it is missing or the same words as the Portuguese.
 */
export function labelTranslation(step: Pick<StepView, "labelPt" | "label">): string | undefined {
  return step.label && step.label !== step.labelPt ? step.label : undefined;
}

/** Splits a text at `{ui_label}`, so the label can be put in as an element. */
export function splitAtLabel(text: string): string[] {
  return text.split("{ui_label}");
}
