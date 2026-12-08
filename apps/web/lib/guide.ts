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

export interface TaskBundle {
  task: TaskFile;
  instruction: InstructionFile;
  strings: Record<string, StringsFile>;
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
  glossary: { id: string; term: string; explanation: string }[];
  branches: { id: string; label: string; body: string }[];
}

export interface GuideView {
  country: string;
  /** The task's folder name, used in URLs. */
  slug: string;
  /** Language the guide text is shown in. */
  lang: string;
  /** False when the interface locale has no translation and English is shown instead. */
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
 * The guide for an interface locale. It uses the locale's translation when the
 * bundle has one (M7), key by key falling back to English, and English otherwise.
 */
export function guideView(
  bundle: CountryBundle,
  slug: string,
  locale: string,
): GuideView | undefined {
  const entry = taskEntry(bundle, slug);
  if (!entry) return undefined;
  const { task, instruction, strings } = entry;
  const english = strings[SOURCE_LOCALE];
  const translation = locale === SOURCE_LOCALE ? undefined : strings[locale];
  const lang = translation ? locale : SOURCE_LOCALE;
  const text = (...path: string[]) => textAt(translation, path) ?? textAt(english, path);
  const required = (...path: string[]) => text(...path) ?? "";

  const explanations = bundle.glossary.explanations;
  const explain = (id: string) =>
    textAt(explanations[lang], [id]) ?? textAt(explanations[SOURCE_LOCALE], [id]) ?? "";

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
          explanation: explain(id),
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

/** Languages a guide has its own text in: English and every translation. */
export function guideLanguages(bundle: CountryBundle, slug: string): string[] {
  const entry = taskEntry(bundle, slug);
  return entry ? Object.keys(entry.strings).sort() : [];
}

/** Splits a text at `{ui_label}`, so the label can be put in as an element. */
export function splitAtLabel(text: string): string[] {
  return text.split("{ui_label}");
}
