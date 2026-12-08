// Public markdown of the guides, for AI chats and search engines
// (docs/instruction-format.md §6): one file per step and an llms.txt index. Pure.
import type { GuideView, StepView } from "./guide";

/** Path of a step's markdown file. */
export function stepFilePath(
  guide: Pick<GuideView, "country" | "slug">,
  step: string,
  lang: string,
) {
  return `/i/${guide.country}/${guide.slug}/${step}.${lang}.md`;
}

/** Path of a step's page in the app. */
export function stepPagePath(
  guide: Pick<GuideView, "country" | "slug">,
  step: string,
  locale: string,
) {
  return `/${locale}/${guide.country}/${guide.slug}/${step}`;
}

const DRAFT =
  "Draft: this guide has not been checked against official sources yet. Check every step on the portal.";

/** The portal label as the page shows it: the Portuguese words, then their translation. */
function withLabel(text: string, step: StepView): string {
  if (!step.labelPt) return text;
  const label = step.label ? `"${step.labelPt}" (${step.label})` : `"${step.labelPt}"`;
  return text.replaceAll("{ui_label}", label);
}

/** One step of a guide as a self-contained markdown document. */
export function renderStepMarkdown(guide: GuideView, stepId: string): string | undefined {
  const index = guide.steps.findIndex((step) => step.id === stepId);
  const step = guide.steps[index];
  if (!step) return undefined;
  const total = guide.steps.length;
  const lines: string[] = [
    `# ${guide.title}: step ${step.number} of ${total}`,
    "",
    `## ${step.title}`,
    "",
  ];
  if (guide.draft) lines.push(`> ${DRAFT}`, "");
  lines.push(withLabel(step.body, step), "");
  if (step.labelPt) {
    lines.push(
      `Label on the portal, in Portuguese: "${step.labelPt}"${step.label ? ` (${step.label})` : ""}.`,
      "",
    );
  }
  if (step.url) lines.push(`Link: <${step.url}>`, "");
  if (step.checkpoint)
    lines.push(`**You should now see:** ${withLabel(step.checkpoint, step)}`, "");
  if (step.screenshot)
    lines.push(`Screenshot (${step.screenshot.page}): ${step.screenshot.capture}`, "");
  if (step.branches.length > 0) {
    lines.push("### Something different?", "");
    for (const branch of step.branches) lines.push(`- **${branch.label}** ${branch.body}`);
    lines.push("");
  }
  if (step.glossary.length > 0) {
    lines.push("### Words on this step", "");
    for (const word of step.glossary) lines.push(`- **${word.term}**: ${word.explanation}`);
    lines.push("");
  }
  const previous = guide.steps[index - 1];
  const next = guide.steps[index + 1];
  if (previous)
    lines.push(
      `Previous step: [${previous.title}](${stepFilePath(guide, previous.id, guide.lang)})`,
    );
  if (next) lines.push(`Next step: [${next.title}](${stepFilePath(guide, next.id, guide.lang)})`);
  lines.push(`Guide in the Helpino app: ${stepPagePath(guide, step.id, guide.lang)}`, "");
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
