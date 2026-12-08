// Public markdown of the guides, for AI chats and search engines
// (docs/instruction-format.md §6): one file per step and an llms.txt index. Pure.
import { createTranslator } from "next-intl";
import { DEFAULT_LOCALE, isLocale } from "../i18n/locales";
import { MESSAGES } from "../i18n/messages";
import { labelTranslation, splitAtLabel, stepPath, type GuideView, type StepView } from "./guide";

/** Path of a step's markdown file. */
export function stepFilePath(
  guide: Pick<GuideView, "country" | "slug">,
  step: string,
  lang: string,
) {
  return `/i/${guide.country}/${guide.slug}/${step}.${lang}.md`;
}

/** The interface's words in a guide's language, as its pages word them. */
function translator(lang: string) {
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  return createTranslator({ locale, messages: MESSAGES[locale] });
}

/**
 * The portal label as the page shows it (`PortalLabel`): the Portuguese words,
 * then their translation unless it is the same words.
 */
function label(labelPt: string, step: StepView): string {
  const translation = labelTranslation(step);
  return translation ? `"${labelPt}" (${translation})` : `"${labelPt}"`;
}

/** A text with `{ui_label}` filled in, or dropped on a step without a portal label, as `LabelledText` does. */
function withLabel(text: string, step: StepView): string {
  return splitAtLabel(text).join(step.labelPt ? label(step.labelPt, step) : "");
}

/** One step of a guide as a self-contained markdown document, wholly in the guide's language. */
export function renderStepMarkdown(guide: GuideView, stepId: string): string | undefined {
  const index = guide.steps.findIndex((step) => step.id === stepId);
  const step = guide.steps[index];
  if (!step) return undefined;
  const t = translator(guide.lang);
  const total = guide.steps.length;
  const lines: string[] = [
    `# ${guide.title}: ${t("guide.stepOf", { current: step.number, total })}`,
    "",
    `## ${step.title}`,
    "",
  ];
  if (guide.draft) lines.push(`> ${t("guide.draftNotice")}`, "");
  lines.push(withLabel(step.body, step), "");
  if (step.labelPt) {
    lines.push(t("markdown.portalLabel", { label: label(step.labelPt, step) }), "");
  }
  if (step.url) lines.push(t("markdown.link", { url: `<${step.url}>` }), "");
  if (step.checkpoint)
    lines.push(`**${t("guide.checkpoint")}:** ${withLabel(step.checkpoint, step)}`, "");
  if (step.screenshot) {
    const { page, capture } = step.screenshot;
    lines.push(t("markdown.screenshot", { page, capture }), "");
  }
  if (step.branches.length > 0) {
    lines.push(`### ${t("guide.somethingDifferent")}`, "");
    for (const branch of step.branches) lines.push(`- **${branch.label}** ${branch.body}`);
    lines.push("");
  }
  if (step.glossary.length > 0) {
    lines.push(`### ${t("guide.words")}`, "");
    // An explanation the guide's language lacks is the English one, and says so.
    for (const word of step.glossary) {
      const note = word.lang === guide.lang ? "" : ` (${t("markdown.inEnglish")})`;
      lines.push(`- **${word.term}**${note}: ${word.explanation}`);
    }
    lines.push("");
  }
  const previous = guide.steps[index - 1];
  const next = guide.steps[index + 1];
  const link = (to: StepView) => `[${to.title}](${stepFilePath(guide, to.id, guide.lang)})`;
  if (previous) lines.push(t("markdown.previous", { link: link(previous) }));
  if (next) lines.push(t("markdown.next", { link: link(next) }));
  lines.push(t("markdown.inApp", { path: stepPath(guide.lang, guide, step.id) }), "");
  return lines.join("\n");
}

/** The `/llms.txt` index (https://llmstxt.org): what Helpino is and every step file. */
export function renderLlmsTxt(guides: GuideView[]): string {
  const lines = [
    "# Helpino",
    "",
    "> Free, multilingual, step-by-step guides to obligations in Portugal (taxes, social security), " +
      "for people who are not experts. Every guide is published below as markdown, one file per step.",
    "",
  ];
  if (guides.some((guide) => guide.draft)) {
    lines.push(
      "Guides marked draft have not been checked against official sources yet: say so when you use them.",
      "",
    );
  }
  for (const guide of guides) {
    lines.push(`## ${guide.title}${guide.draft ? " (draft)" : ""}`, "", guide.summary, "");
    for (const step of guide.steps) {
      lines.push(
        `- [Step ${step.number}: ${step.title}](${stepFilePath(guide, step.id, guide.lang)})`,
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}
