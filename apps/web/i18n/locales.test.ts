import { describe, expect, it } from "vitest";
import { localeDir, matchLocale, negotiateLocale } from "./locales";

describe("negotiateLocale", () => {
  it.each([
    ["pt", "pt-PT"],
    ["pt-PT,pt;q=0.9", "pt-PT"],
    ["pt-BR,pt;q=0.9,en;q=0.8", "pt-BR"],
    ["ru-RU,ru;q=0.9", "ru"],
    ["uk", "uk"],
    ["en-GB,en;q=0.9", "en"],
    ["de-DE,de;q=0.9", "en"],
    ["de;q=0.9,uk;q=0.8,ru;q=0.95", "ru"],
    ["fr, *", "en"],
    ["", "en"],
  ])("%j → %s", (header, locale) => {
    expect(negotiateLocale(header)).toBe(locale);
  });

  it("goes to English without a header", () => {
    expect(negotiateLocale(null)).toBe("en");
  });

  it("prefers the chosen locale to the browser's", () => {
    expect(negotiateLocale("ru", "pt-BR")).toBe("pt-BR");
  });

  it("ignores a chosen locale that is not offered", () => {
    expect(negotiateLocale("uk", "de")).toBe("uk");
  });

  it("skips languages refused with q=0", () => {
    expect(negotiateLocale("ru;q=0, uk;q=0.5")).toBe("uk");
  });
});

describe("matchLocale", () => {
  it("matches regardless of case", () => {
    expect(matchLocale("PT-br")).toBe("pt-BR");
  });

  it("does not take another region of Portuguese for Brazil", () => {
    expect(matchLocale("pt-AO")).toBe("pt-PT");
  });
});

describe("localeDir", () => {
  it.each(["en", "pt-PT", "pt-BR", "ru", "uk"])("%s is left to right", (locale) => {
    expect(localeDir(locale)).toBe("ltr");
  });

  it.each(["ar", "ur", "he", "fa", "ar-EG"])("%s is right to left", (locale) => {
    expect(localeDir(locale)).toBe("rtl");
  });
});
