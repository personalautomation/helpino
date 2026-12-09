import { existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Findings } from "./findings.ts";
import { validateFile, type SchemaKind } from "./schemas.ts";
import { readYaml, type YamlFile } from "./source-file.ts";
import type {
  CountryFile,
  EventFile,
  GlossaryFile,
  InstructionFile,
  RuleFile,
  RuleTestCase,
  StringsFile,
  TaskFile,
} from "./types.ts";

/**
 * A file of a known kind. `valid` is false when it failed to parse or broke its
 * schema: the error is reported, and cross-file checks leave the file alone.
 */
export interface Loaded<T> {
  file: YamlFile<T>;
  valid: boolean;
}

export interface TaskContent {
  /** The task's folder name. */
  folder: string;
  /** The task id it must have: `<country>.<folder>`. */
  id: string;
  /** Path of the task folder relative to the repository root. */
  dir: string;
  task?: Loaded<TaskFile>;
  instruction?: Loaded<InstructionFile>;
  /** strings/<locale>.yaml by locale. */
  strings: Map<string, Loaded<StringsFile>>;
}

export interface CountryContent {
  /** The country folder name. */
  id: string;
  dir: string;
  country?: Loaded<CountryFile>;
  glossary?: Loaded<GlossaryFile>;
  glossaryStrings: Map<string, Loaded<StringsFile>>;
  events: Map<string, Loaded<EventFile>>;
  eventStrings: Map<string, Loaded<StringsFile>>;
  tasks: TaskContent[];
  rules: Loaded<RuleFile>[];
  /** Fixture files, `rules/<year>/<rule>.test.yaml`, each next to its rule. */
  ruleTests: Loaded<RuleTestCase[]>[];
  /** Rule strings (alert texts) by tax year, then locale. */
  ruleStrings: Map<string, Map<string, Loaded<StringsFile>>>;
}

export interface Content {
  root: string;
  countries: CountryContent[];
}

const YAML = /\.ya?ml$/;

/** Reads `content/*` under `root`, validating each file against the schema chosen by its path. */
export function loadContent(root: string, findings: Findings): Content {
  const contentDir = join(root, "content");
  if (!existsSync(contentDir)) {
    findings.error(`no content folder at ${contentDir}`);
    return { root, countries: [] };
  }
  const rel = (path: string) => relative(root, path).split(sep).join("/");

  const load = <T>(path: string, kind: SchemaKind): Loaded<T> => {
    const file = readYaml<T>(path, rel(path));
    return { file, valid: validateFile(file, kind, findings) };
  };
  const unknown = (path: string) =>
    findings.error("not a known content file (see docs/instruction-format.md §1)", {
      file: rel(path),
    });
  const loadStrings = (dir: string, into: Map<string, Loaded<StringsFile>>) => {
    for (const name of list(dir)) {
      const path = join(dir, name);
      if (isDir(path) || !YAML.test(name)) unknown(path);
      else into.set(name.replace(YAML, ""), load(path, "strings"));
    }
  };

  const countries: CountryContent[] = [];
  for (const id of list(contentDir).filter((name) => isDir(join(contentDir, name)))) {
    const dir = join(contentDir, id);
    const country: CountryContent = {
      id,
      dir: rel(dir),
      glossaryStrings: new Map(),
      events: new Map(),
      eventStrings: new Map(),
      tasks: [],
      rules: [],
      ruleTests: [],
      ruleStrings: new Map(),
    };
    countries.push(country);

    for (const name of list(dir)) {
      const path = join(dir, name);
      if (name === "country.yaml") country.country = load(path, "country");
      else if (name === "shot-list.md") continue;
      else if (name === "glossary" && isDir(path)) {
        for (const entry of list(path)) {
          const file = join(path, entry);
          if (entry === "terms.yaml") country.glossary = load(file, "glossary-terms");
          else if (YAML.test(entry) && !isDir(file))
            country.glossaryStrings.set(entry.replace(YAML, ""), load(file, "strings"));
          else unknown(file);
        }
      } else if (name === "events" && isDir(path)) {
        for (const entry of list(path)) {
          const file = join(path, entry);
          if (entry === "strings" && isDir(file)) loadStrings(file, country.eventStrings);
          else if (YAML.test(entry) && !isDir(file))
            country.events.set(entry.replace(YAML, ""), load(file, "event"));
          else unknown(file);
        }
      } else if (name === "tasks" && isDir(path)) {
        for (const folder of list(path)) {
          const taskDir = join(path, folder);
          if (!isDir(taskDir)) {
            unknown(taskDir);
            continue;
          }
          const task: TaskContent = {
            folder,
            id: `${id}.${folder}`,
            dir: rel(taskDir),
            strings: new Map(),
          };
          country.tasks.push(task);
          for (const entry of list(taskDir)) {
            const file = join(taskDir, entry);
            if (entry === "task.yaml") task.task = load(file, "task");
            else if (entry === "instruction.yaml") task.instruction = load(file, "instruction");
            else if (entry === "strings" && isDir(file)) loadStrings(file, task.strings);
            else if (entry === "media" && isDir(file)) continue;
            else unknown(file);
          }
        }
      } else if (name === "rules" && isDir(path)) {
        for (const year of list(path)) {
          const yearDir = join(path, year);
          if (!/^\d{4}$/.test(year) || !isDir(yearDir)) {
            unknown(yearDir);
            continue;
          }
          for (const entry of list(yearDir)) {
            const file = join(yearDir, entry);
            if (entry.endsWith(".test.yaml") && !isDir(file)) {
              country.ruleTests.push(load(file, "rule-test"));
            } else if (entry === "strings" && isDir(file)) {
              const strings = new Map<string, Loaded<StringsFile>>();
              loadStrings(file, strings);
              country.ruleStrings.set(year, strings);
            } else if (entry.endsWith(".yaml") && !isDir(file)) {
              country.rules.push(load(file, "rule"));
            } else if (YAML.test(entry) && !isDir(file)) {
              // Only `.yaml`: a fixture file is found by its rule's name (`<rule>.test.yaml`).
              findings.error("rule and fixture files end in .yaml, not .yml", { file: rel(file) });
            } else unknown(file);
          }
        }
      } else unknown(path);
    }
  }
  return { root, countries };
}

function list(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => !name.startsWith("."))
    .sort();
}

function isDir(path: string): boolean {
  return statSync(path).isDirectory();
}
