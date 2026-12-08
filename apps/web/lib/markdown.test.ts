import { describe, expect, it } from "vitest";
import bundle from "../../../packages/content-schema/fixtures/valid/expected-bundle.json";
import { guideView, type CountryBundle, type GuideView } from "./guide";
import { renderLlmsTxt, renderStepMarkdown } from "./markdown";

const guide = guideView(bundle as unknown as CountryBundle, "sample-task", "en") as GuideView;

describe("renderStepMarkdown", () => {
  const markdown = renderStepMarkdown(guide, "open-portal") ?? "";

  it("heads the file with the guide, the step's place and its title", () => {
    expect(markdown).toMatch(/^# Do the sample task: step 1 of 2\n\n## Open the portal\n/);
  });

  it("says the guide is a draft", () => {
    expect(markdown).toContain("> Draft: this guide has not been checked against official sources");
  });

  it("puts the Portuguese label with its translation into the text", () => {
    expect(markdown).toContain('Tap "Entrar" (Log in). Use NIF');
    expect(markdown).not.toContain("{ui_label}");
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

describe("renderLlmsTxt", () => {
  it("lists every step file of every guide", () => {
    const text = renderLlmsTxt([guide]);
    expect(text).toMatch(/^# Helpino\n\n> /);
    expect(text).toContain("## Do the sample task (draft)");
    expect(text).toContain("- [Step 1: Open the portal](/i/zz/sample-task/open-portal.en.md)");
    expect(text).toContain("- [Step 2: Done](/i/zz/sample-task/done.en.md)");
  });
});
