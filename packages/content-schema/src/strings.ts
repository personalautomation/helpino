import { createHash } from "node:crypto";
import type { StringsFile } from "./types.ts";

/** Keys of a strings file that are metadata, not text. */
export const META_KEYS = new Set(["_meta", "_hashes"]);

/** Flattens nested texts into `steps.open-portal.title → text`, skipping metadata. */
export function flattenStrings(strings: StringsFile, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(strings)) {
    if (prefix === "" && META_KEYS.has(key)) continue;
    const path = prefix === "" ? key : `${prefix}.${key}`;
    if (typeof value === "string") flat.set(path, value);
    else if (value && typeof value === "object") {
      for (const [inner, text] of flattenStrings(value as StringsFile, path)) flat.set(inner, text);
    }
  }
  return flat;
}

/** Short hash of one English text: what a translated key records in `_hashes` (decision C8, per key). */
export function sourceHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);
}

/** `_hashes` for a translation made now from these English strings. M7 writes them when it adds translations. */
export function hashStrings(english: StringsFile): Record<string, string> {
  return Object.fromEntries(
    [...flattenStrings(english)].map(([key, text]) => [key, sourceHash(text)]),
  );
}

export interface TranslationState {
  /** English changed since the translation was made, or no hash was recorded. */
  stale: string[];
  /** English has the key, the translation does not. */
  missing: string[];
  /** The translation has a key English no longer has. */
  orphan: string[];
  fresh: number;
}

/** Compares a translation with the English source, key by key. */
export function classifyTranslation(
  english: StringsFile,
  translation: StringsFile,
): TranslationState {
  const source = flattenStrings(english);
  const translated = flattenStrings(translation);
  const hashes = (translation["_hashes"] ?? {}) as Record<string, string>;
  const state: TranslationState = { stale: [], missing: [], orphan: [], fresh: 0 };
  for (const [key, text] of source) {
    if (!translated.has(key)) state.missing.push(key);
    else if (hashes[key] !== sourceHash(text)) state.stale.push(key);
    else state.fresh += 1;
  }
  for (const key of translated.keys()) if (!source.has(key)) state.orphan.push(key);
  return state;
}

/** Top-level ICU arguments of a message: `{ui_label}`, `{count, plural, …}` → ui_label, count. */
export function icuArguments(text: string): string[] {
  const names: string[] = [];
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === "{") {
      if (depth === 0) {
        const match = /^\{\s*([A-Za-z_][\w]*)\s*[,}]/.exec(text.slice(index));
        if (match?.[1]) names.push(match[1]);
      }
      depth += 1;
    } else if (char === "}") depth = Math.max(0, depth - 1);
  }
  return names;
}
