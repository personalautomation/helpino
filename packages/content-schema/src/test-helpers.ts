import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { checkContent } from "./check.ts";

/** The minimal valid fixture country `zz` (content/zz under this folder). */
export const FIXTURE_ROOT = join(import.meta.dirname, "..", "fixtures", "valid");
export const REPO_ROOT = join(import.meta.dirname, "..", "..", "..");
export const TASK = "content/zz/tasks/sample-task";

const copies: string[] = [];
afterEach(() => {
  for (const dir of copies.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** A throwaway copy of the fixture, to break one thing in. */
export function fixtureCopy(): string {
  const dir = mkdtempSync(join(tmpdir(), "helpino-content-"));
  cpSync(FIXTURE_ROOT, dir, { recursive: true });
  copies.push(dir);
  return dir;
}

export interface Edit {
  file: string;
  from: string | RegExp;
  to: string;
}

/** Copies the fixture, applies the edits (each must match), and checks it. */
export function checkWith(...edits: Edit[]) {
  const root = fixtureCopy();
  for (const { file, from, to } of edits) {
    const path = join(root, file);
    const text = readFileSync(path, "utf8");
    const changed = text.replace(from, to);
    if (changed === text) throw new Error(`edit did not apply to ${file}: ${String(from)}`);
    writeFileSync(path, changed);
  }
  return checkContent(root);
}
