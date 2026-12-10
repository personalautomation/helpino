import { describe, expect, it } from "vitest";
import ru from "../messages/ru.json";
import { guideView, type GuideView, type StepView } from "./guide";
import { renderLlmsTxt, renderStepMarkdown } from "./markdown";
import { completeRussian, fixture } from "./test-bundles";

const guide = guideView(fixture, "sample-task", "en") as GuideView;

/** The English guide with its first step changed. */
function withFirstStep(change: Partial<StepView>): GuideView {
  const [first, ...rest] = guide.steps;
  return { ...guide, steps: [{ ...first!, ...change }, ...rest] };
}

describe("renderStepMarkdown", () => {
  const markdown = renderStepMarkdown(guide, "open-portal") ?? "";

  it("heads the file with the guide, the step's place and its title", () => {
    expect(markdown).toMatch(/^# Do the sample task: Step 1 of 2\n\n## Open the portal\n/);
  });

  it("says the guide is a draft", () => {
    expect(markdown).toContain("> Draft: this guide has not been checked against official sources");
  });

  it("puts the Portuguese label with its translation into the text", () => {
    expect(markdown).toContain('Tap "Entrar" (Log in). Use NIF');
    expect(markdown).toContain('Label on the portal, in Portuguese: "Entrar" (Log in).');
    expect(markdown).not.toContain("{ui_label}");
  });

  it("does not repeat a label whose translation is the Portuguese words", () => {
    const same = renderStepMarkdown(withFirstStep({ label: "Entrar" }), "open-portal") ?? "";
    expect(same).toContain('Tap "Entrar". Use NIF');
    expect(same).toContain('Label on the portal, in Portuguese: "Entrar".');
    expect(same).not.toContain("(Entrar)");
  });

  it("drops {ui_label} on a step without a portal label, as the page does", () => {
    const unlabelled = { ...guide.steps[0]! };
    delete unlabelled.labelPt;
    delete unlabelled.label;
    const text = renderStepMarkdown(
      { ...guide, steps: [unlabelled, ...guide.steps.slice(1)] },
      "open-portal",
    );
    expect(text).toContain("Tap . Use NIF");
    expect(text).not.toContain("{ui_label}");
    expect(text).not.toContain("Label on the portal");
  });

  it("has the checkpoint, branches, words, link and the way on", () => {
    expect(markdown).toContain("**You should now see:** You see the home page.");
    expect(markdown).toContain("- **I forgot my password** Ask for a new one.");
    expect(markdown).toMatch(/### Words on this step\n\n- \*\*.+\*\*: \w/);
    expect(markdown).toMatch(/Link: <https:\/\/.+>/);
    expect(markdown).toContain("Next step: [Done](/i/zz/sample-task/done.en.md)");
    expect(markdown).toContain("Guide in the Helpino app: /en/zz/sample-task/open-portal");
  });

  it("leaves out what a step does not have", () => {
    const last = renderStepMarkdown(guide, "done") ?? "";
    expect(last).not.toContain("You should now see");
    expect(last).not.toContain("Next step");
    expect(last).toContain("Previous step: [Open the portal](/i/zz/sample-task/open-portal.en.md)");
  });

  it("has no file for an unknown step", () => {
    expect(renderStepMarkdown(guide, "nope")).toBeUndefined();
  });
});

describe("renderStepMarkdown of a translated guide", () => {
  const russian = guideView(
    completeRussian({ receipt: "RU Paid." }),
    "sample-task",
    "ru",
  ) as GuideView;
  const first = renderStepMarkdown(russian, "open-portal") ?? "";
  const last = renderStepMarkdown(russian, "done") ?? "";

  it("words its headings and notices in the guide's language", () => {
    expect(first).toMatch(/^# RU Do the sample task: Шаг 1 из 2\n\n## RU Open the portal\n/);
    expect(first).toContain(`> ${ru.guide.draftNotice}`);
    expect(first).toContain('RU Tap "Entrar" (RU Log in).');
    expect(first).toContain('Надпись на портале, по-португальски: "Entrar" (RU Log in).');
    expect(first).toContain(`**${ru.guide.checkpoint}:** RU You see the home page.`);
    expect(first).toContain(`### ${ru.guide.somethingDifferent}`);
    expect(first).toContain(`### ${ru.guide.words}`);
    expect(first).toMatch(/Ссылка: <https:\/\/.+>/);
    expect(first).toContain("Снимок экрана (");
    expect(first).toContain("Следующий шаг: [RU Done](/i/zz/sample-task/done.ru.md)");
    expect(first).toContain("Инструкция в приложении Helpino: /ru/zz/sample-task/open-portal");
    expect(last).toContain(
      "Предыдущий шаг: [RU Open the portal](/i/zz/sample-task/open-portal.ru.md)",
    );
  });

  it("marks a word explained in English, and only that one", () => {
    expect(first).toMatch(/- \*\*.+\*\*: RU Paid\./);
    const untranslated = renderStepMarkdown(
      guideView(completeRussian(), "sample-task", "ru") as GuideView,
      "open-portal",
    );
    expect(untranslated).toMatch(/- \*\*.+\*\* \(на английском\): \w/);
  });

  it("has none of the English interface words", () => {
    for (const english of [
      "Step ",
      "step ",
      "Draft:",
      "Label on the portal",
      "Link:",
      "Screenshot",
      "You should now see",
      "Something different?",
      "Words on this step",
      "Previous step",
      "Next step",
      "Guide in the Helpino app",
    ]) {
      expect(first + last, english).not.toContain(english);
    }
  });
});

describe("renderLlmsTxt", () => {
  it("lists every step file of every guide", () => {
    const text = renderLlmsTxt([guide]);
    expect(text).toMatch(/^# Helpino\n\n> /);
    expect(text).toContain("## Do the sample task (draft)");
    expect(text).toContain("- [Step 1: Open the portal](/i/zz/sample-task/open-portal.en.md)");
    expect(text).toContain("- [Step 2: Done](/i/zz/sample-task/done.en.md)");
  });
});
