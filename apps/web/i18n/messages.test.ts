import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOCALES } from "./locales";

const dir = join(import.meta.dirname, "../messages");
const read = (locale: string): unknown =>
  JSON.parse(readFileSync(join(dir, `${locale}.json`), "utf8"));

/** Dotted paths of every string in a messages file. */
function keys(value: unknown, prefix = ""): string[] {
  if (typeof value === "string") return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    keys(child, prefix ? `${prefix}.${key}` : key),
  );
}

/** The message at a dotted path. */
const at = (messages: unknown, key: string): string =>
  key
    .split(".")
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], messages) as string;

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("interface messages", () => {
  const source = read("en");
  const english = keys(source).sort();

  it.each(LOCALES.filter((locale) => locale !== "en"))(
    "%s has exactly the English keys",
    (locale) => {
      expect(keys(read(locale)).sort()).toEqual(english);
    },
  );

  it.each(LOCALES)("%s has no empty message", (locale) => {
    const messages = read(locale);
    for (const key of english) expect(at(messages, key), key).not.toBe("");
  });

  it.each(LOCALES)("%s keeps the placeholders of English", (locale) => {
    const messages = read(locale);
    for (const key of english) {
      expect(placeholders(at(messages, key)), key).toEqual(placeholders(at(source, key)));
    }
  });
});
