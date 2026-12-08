import { describe, expect, it } from "vitest";
import {
  guideLanguages,
  guideView,
  labelTranslation,
  splitAtLabel,
  taskSlug,
  type CountryBundle,
} from "./guide";
import { completeRussian, fixture } from "./test-bundles";

/** The fixture with the ru translation state replaced. */
function withRussianState(state: { stale: string[]; missing: string[] }): CountryBundle {
  const copy = completeRussian();
  copy.tasks["zz.sample-task"]!.translation["ru"] = {
    status: "machine",
    reviewed_by: [],
    ...state,
  };
  return copy;
}

describe("guideView", () => {
  it("shows English to an English interface", () => {
    const guide = guideView(fixture, "sample-task", "en");
    expect(guide).toMatchObject({
      lang: "en",
      translated: true,
      draft: true,
      title: "Do the sample task",
    });
  });

  it("falls back to English, marked untranslated, when the locale has no translation", () => {
    const guide = guideView(fixture, "sample-task", "uk");
    expect(guide).toMatchObject({ lang: "en", translated: false, title: "Do the sample task" });
  });

  it("uses a complete, current translation wholly", () => {
    const guide = guideView(completeRussian(), "sample-task", "ru");
    expect(guide).toMatchObject({ lang: "ru", translated: true, title: "RU Do the sample task" });
    expect(guide?.steps[0]?.title).toBe("RU Open the portal");
    expect(guide?.steps[1]?.title).toBe("RU Done");
  });

  it.each([
    ["a missing key", { stale: [], missing: ["steps.done.title"] }],
    ["a stale key", { stale: ["steps.open-portal.title"], missing: [] }],
  ])("shows the whole guide in English, marked untranslated, when ru has %s", (_, state) => {
    const guide = guideView(withRussianState(state), "sample-task", "ru");
    expect(guide).toMatchObject({ lang: "en", translated: false, title: "Do the sample task" });
    expect(guide?.steps.map((step) => step.title)).toEqual(["Open the portal", "Done"]);
    expect(guide?.steps[0]?.label).toBe("Log in");
  });

  it("reads the translation state the pipeline wrote (the fixture's ru is partial)", () => {
    expect(guideView(fixture, "sample-task", "ru")).toMatchObject({
      lang: "en",
      translated: false,
    });
  });

  it("explains a term in the guide's language, or in English marked as English", () => {
    const own = guideView(completeRussian({ receipt: "RU Paid." }), "sample-task", "ru");
    expect(own?.steps[0]?.glossary[0]).toMatchObject({ explanation: "RU Paid.", lang: "ru" });
    const fallback = guideView(completeRussian({ nif: "RU Tax number." }), "sample-task", "ru");
    expect(fallback?.steps[0]?.glossary[0]).toMatchObject({
      explanation: "A document that says you were paid.",
      lang: "en",
    });
  });

  it("gives a step everything its page shows", () => {
    const step = guideView(fixture, "sample-task", "en")?.steps[0];
    expect(step).toMatchObject({
      id: "open-portal",
      number: 1,
      kind: "navigate",
      body: "Tap {ui_label}. Use NIF 999999990 in examples.",
      labelPt: "Entrar",
      label: "Log in",
      checkpoint: "You see the home page.",
      branches: [
        { id: "forgot-password", label: "I forgot my password", body: "Ask for a new one." },
        { id: "wrong-page", label: "I see another page", body: "" },
      ],
    });
    expect(step?.url).toMatch(/^https:\/\//);
    expect(step?.screenshot?.src).toMatch(/^\/media\/zz\/tasks\/sample-task\/.+\.svg$/);
    expect(step?.glossary).toEqual([
      {
        id: "receipt",
        term: expect.any(String),
        explanation: expect.stringMatching(/\w/),
        lang: "en",
      },
    ]);
  });

  it("finds no guide for an unknown task", () => {
    expect(guideView(fixture, "no-such-task", "en")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("lists the languages a guide is shown in: English and complete translations", () => {
    expect(guideLanguages(completeRussian(), "sample-task")).toEqual(["en", "ru"]);
  });

  it("does not list a partial or stale translation", () => {
    expect(guideLanguages(fixture, "sample-task")).toEqual(["en"]);
    expect(
      guideLanguages(withRussianState({ stale: ["task.title"], missing: [] }), "sample-task"),
    ).toEqual(["en"]);
  });

  it("shows a label's translation only when it differs from the Portuguese", () => {
    expect(labelTranslation({ labelPt: "Entrar", label: "Log in" })).toBe("Log in");
    expect(labelTranslation({ labelPt: "Entrar", label: "Entrar" })).toBeUndefined();
    expect(labelTranslation({ labelPt: "Entrar" })).toBeUndefined();
  });

  it("takes the country off a task id", () => {
    expect(taskSlug("pt.fatura-recibo")).toBe("fatura-recibo");
  });

  it("splits a text where the label goes", () => {
    expect(splitAtLabel("Tap {ui_label} now")).toEqual(["Tap ", " now"]);
  });
});
