// `pnpm content:check | content:build | content:shotlist [--placeholders]`.
// Run from the repository root with Node's native TypeScript support.
import { writeBundles } from "./bundle.ts";
import { checkContent, type CheckResult } from "./check.ts";
import { formatFinding, type Finding } from "./findings.ts";
import { writePlaceholders, writeShotLists } from "./shotlist.ts";

const USAGE = "usage: cli.ts check | build | shotlist [--placeholders]";

export function main(args: string[], root = process.cwd(), log = console.log): number {
  const [command, ...flags] = args;
  switch (command) {
    case "check":
      return report(checkContent(root), log);
    case "build": {
      const result = checkContent(root);
      if (report(result, log) !== 0) {
        log("content:build refused: fix the errors above first.");
        return 1;
      }
      for (const path of writeBundles(result.content)) log(`wrote ${path}`);
      return 0;
    }
    case "shotlist": {
      const { content } = checkContent(root);
      if (flags.includes("--placeholders")) {
        for (const path of writePlaceholders(content)) log(`wrote ${path}`);
      }
      for (const path of writeShotLists(content)) log(`wrote ${path}`);
      return 0;
    }
    default:
      log(USAGE);
      return 2;
  }
}

/** Prints findings grouped by file, then the summary. Returns the exit code. */
function report({ findings, summary }: CheckResult, log: (line: string) => void): number {
  const print = (title: string, list: Finding[]) => {
    if (list.length === 0) return;
    log(`\n${title}:`);
    const sorted = [...list].sort(
      (a, b) => (a.file ?? "").localeCompare(b.file ?? "") || (a.line ?? 0) - (b.line ?? 0),
    );
    for (const finding of sorted) log(`  ${formatFinding(finding)}`);
  };
  print("Errors", findings.errors);
  print("Warnings", findings.warnings);
  log(
    `\ncontent: ${summary.countries.length} country(ies) (${summary.countries.join(", ") || "none"}), ` +
      `${summary.tasks} task(s), ${summary.steps} step(s), ${summary.events} event(s), ` +
      `${summary.rules} rule(s), ${summary.fixtureCases} fixture case(s), ` +
      `${summary.glossaryTerms} glossary term(s), ` +
      `${summary.placeholders} placeholder screenshot(s)`,
  );
  const errors = findings.errors.length;
  log(`${errors === 0 ? "✓" : "✗"} ${errors} error(s), ${findings.warnings.length} warning(s)`);
  return errors === 0 ? 0 : 1;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
