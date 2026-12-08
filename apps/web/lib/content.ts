// Reads the repository's content through the M1 pipeline. Build time only: every
// page and file that uses it is statically generated, so nothing reads the file
// system on a request.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildCountryBundle, checkContent } from "@helpino/content-schema/pipeline";
import type { CountryBundle } from "./guide";
import { guideLanguages, taskSlug } from "./guide";

/** The repository root: the nearest folder up from here with `content/` and the workspace file. */
export function repoRoot(start = process.cwd()): string {
  for (let dir = start; ; dir = dirname(dir)) {
    if (existsSync(join(dir, "content")) && existsSync(join(dir, "pnpm-workspace.yaml"))) {
      return dir;
    }
    if (dirname(dir) === dir) throw new Error(`no repository root above ${start}`);
  }
}

let cache: CountryBundle[] | undefined;

/** Every country's bundle. Refuses content that fails `content:check`, as `content:build` does. */
export function countryBundles(): CountryBundle[] {
  if (cache) return cache;
  const { content, findings } = checkContent(repoRoot());
  if (findings.errors.length > 0) {
    throw new Error(
      `content:check fails, run \`pnpm content:check\`:\n${findings.errors.map((f) => f.message).join("\n")}`,
    );
  }
  cache = content.countries.map(
    (country) => buildCountryBundle(country) as unknown as CountryBundle,
  );
  return cache;
}

export function countryBundle(country: string): CountryBundle | undefined {
  return countryBundles().find((bundle) => bundle.country.id === country);
}

/** Every guide, as `{ country, task }` URL segments. */
export function allGuides(): { country: string; task: string }[] {
  return countryBundles().flatMap((bundle) =>
    Object.keys(bundle.tasks).map((id) => ({ country: bundle.country.id, task: taskSlug(id) })),
  );
}

/** Every published step file: one per step and language the guide is written in. */
export function allStepFiles(): { country: string; task: string; step: string; lang: string }[] {
  return countryBundles().flatMap((bundle) =>
    Object.values(bundle.tasks).flatMap(({ task, instruction }) => {
      const slug = taskSlug(task.id);
      return guideLanguages(bundle, slug).flatMap((lang) =>
        instruction.steps.map((step) => ({
          country: bundle.country.id,
          task: slug,
          step: step.id,
          lang,
        })),
      );
    }),
  );
}

/** Every screenshot file the guides use, relative to `content/` (`pt/tasks/…/media/x.svg`). */
export function mediaFiles(): string[] {
  return countryBundles().flatMap((bundle) =>
    Object.values(bundle.tasks).flatMap(({ instruction }) =>
      instruction.steps.flatMap((step) => (step.screenshot ? [step.screenshot.file] : [])),
    ),
  );
}

export function mediaPath(file: string): string {
  return join(repoRoot(), "content", file);
}
