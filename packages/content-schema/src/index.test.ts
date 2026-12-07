import { describe, expect, it } from "vitest";
import { isPilotLocale, PILOT_LOCALES, SOURCE_LOCALE } from "./index";

describe("pilot locales", () => {
  it("starts with the source locale", () => {
    expect(PILOT_LOCALES[0]).toBe(SOURCE_LOCALE);
  });

  it("recognises pilot locales and nothing else", () => {
    expect(isPilotLocale("pt-PT")).toBe(true);
    expect(isPilotLocale("pt")).toBe(false);
  });
});
