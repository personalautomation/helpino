import { describe, expect, it } from "vitest";
import bundle from "../../../packages/content-schema/fixtures/valid/expected-bundle.json";
import { guideLanguages, guideView, splitAtLabel, taskSlug, type CountryBundle } from "./guide";

const fixture = bundle as unknown as CountryBundle;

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

  it("uses a translation once the bundle has one, key by key falling back to English", () => {
    const guide = guideView(fixture, "sample-task", "ru");
    expect(guide).toMatchObject({ lang: "ru", translated: true, title: "RU Do the sample task" });
    expect(guide?.steps[0]?.title).toBe("RU Open the portal");
    expect(guide?.steps[1]?.title).toBe("Done"); // missing in ru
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
      { id: "receipt", term: expect.any(String), explanation: expect.stringMatching(/\w/) },
    ]);
  });

  it("finds no guide for an unknown task", () => {
    expect(guideView(fixture, "no-such-task", "en")).toBeUndefined();
  });
});

describe("helpers", () => {
  it("lists the languages a guide is written in", () => {
    expect(guideLanguages(fixture, "sample-task")).toEqual(["en", "ru"]);
  });

  it("takes the country off a task id", () => {
    expect(taskSlug("pt.fatura-recibo")).toBe("fatura-recibo");
  });

  it("splits a text where the label goes", () => {
    expect(splitAtLabel("Tap {ui_label} now")).toEqual(["Tap ", " now"]);
  });
});
