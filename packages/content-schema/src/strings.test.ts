import { describe, expect, it } from "vitest";
import { isPilotLocale, PILOT_LOCALES, SOURCE_LOCALE } from "./index.ts";
import {
  classifyTranslation,
  flattenStrings,
  hashStrings,
  icuArguments,
  sourceHash,
} from "./strings.ts";

describe("pilot locales", () => {
  it("starts with the source locale", () => {
    expect(PILOT_LOCALES[0]).toBe(SOURCE_LOCALE);
  });

  it("recognises pilot locales and nothing else", () => {
    expect(isPilotLocale("pt-PT")).toBe(true);
    expect(isPilotLocale("pt")).toBe(false);
  });
});

describe("per-key translation pinning", () => {
  const english = { task: { title: "Issue it", summary: "Now" }, steps: { a: { title: "Open" } } };

  it("flattens nested texts and skips metadata", () => {
    expect([...flattenStrings({ _meta: { source: "en" }, ...english }).keys()]).toEqual([
      "task.title",
      "task.summary",
      "steps.a.title",
    ]);
  });

  it("hashes each English text on its own", () => {
    expect(hashStrings(english)).toEqual({
      "task.title": sourceHash("Issue it"),
      "task.summary": sourceHash("Now"),
      "steps.a.title": sourceHash("Open"),
    });
    expect(sourceHash("Open")).toMatch(/^[0-9a-f]{12}$/);
  });

  it("classifies every key as fresh, stale, missing or orphan", () => {
    const translation = {
      _hashes: { ...hashStrings(english), "task.summary": sourceHash("Earlier") },
      task: { title: "Выписать", summary: "Сейчас" },
      steps: { b: { title: "Лишний" } },
    };
    expect(classifyTranslation(english, translation)).toEqual({
      fresh: 1,
      stale: ["task.summary"],
      missing: ["steps.a.title"],
      orphan: ["steps.b.title"],
    });
  });

  it("treats a key without a recorded hash as stale", () => {
    expect(classifyTranslation(english, { task: { title: "x", summary: "y" } }).stale).toEqual([
      "task.title",
      "task.summary",
    ]);
  });
});

describe("ICU arguments", () => {
  it("finds top-level arguments only", () => {
    expect(
      icuArguments("Tap {ui_label}, then {count, plural, one {# day} other {# days}}."),
    ).toEqual(["ui_label", "count"]);
    expect(icuArguments("No arguments")).toEqual([]);
  });
});
