import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  checkLogic,
  ledgerUpdates,
  replay,
  type CheckScope,
  type EngineContent,
  type ReplayResult,
  type Root,
} from "@helpino/rules-engine";
import { buildCountryBundle } from "./bundle.ts";
import { at, Findings, type Where } from "./findings.ts";
import { isPilotLocale, SOURCE_LOCALE } from "./index.ts";
import {
  loadContent,
  type Content,
  type CountryContent,
  type Loaded,
  type TaskContent,
} from "./load.ts";
import { renderShotList, SHOT_LIST } from "./shotlist.ts";
import { formatPath, type DataPath, type YamlFile } from "./source-file.ts";
import { classifyTranslation, flattenStrings, icuArguments, META_KEYS } from "./strings.ts";
import {
  SCREEN_CHANGING_KINDS,
  type EventFile,
  type InstructionFile,
  type RuleFile,
  type RuleTestCase,
  type Screenshot,
  type StringsFile,
  type TaskFile,
} from "./types.ts";

/**
 * A number shaped like a NIF (9 digits) or a NISS (11), written together or in
 * groups of three with one kind of separator (space, no-break space, full stop
 * or hyphen), see scanText. Group 2 is the separator. A comma next to it is
 * judged in scanText (a list or a decimal). The match is a lookahead, so
 * matches overlap: a group of three before a NIF (100 123 456 789) does not
 * hide it.
 */
const NUMBER_LIKE_NIF =
  /(?<!\d)(?<!\d\.)(?=(\d{3}([ \u00A0.-]?)\d{3}\2\d{3}(?:\2\d{2})?)(?!\d|\.\d))/g;
/** The same shape, as the whole digit run on the other side of a comma (a list of NIFs). */
const NIF_AFTER_COMMA = /^,\d{3}([ \u00A0.-]?)\d{3}\1\d{3}(?:\1\d{2})?(?!\d|[.-]\d)/;
const NIF_BEFORE_COMMA = /(?<!\d|\d[.-])\d{3}([ \u00A0.-]?)\d{3}\1\d{3}(?:\1\d{2})?,$/;
/**
 * Country codes taken for a phone prefix before a grouped number (+351 217 206
 * 700, +34 912 345 678, +48 …): Portugal and its neighbours, the countries
 * most of its residents come from, and the Portuguese-speaking ones. Not every
 * one writes its phones in three groups of three (+44 has ten digits), so a
 * real NIF after one of them passes; a `+` with any other digits is not taken
 * for a phone (saldo +100 245 678 901). A phone with a code not listed here
 * that is refused by chance has its code added. Only 351 is also read as the
 * start of a match, and only before the phone's last group (+351 217 207 000,
 * in scanText); a refused phone whose other three-digit code starts a valid
 * NIF is grouped otherwise (+420 24 567 12 34), since telling it from a longer
 * number led nowhere. A run joined by full stops is never read (no match).
 */
const PHONE_CODES = [
  "351",
  "34",
  "33",
  "31",
  "32",
  "40",
  "41",
  "44",
  "48",
  "212",
  "244",
  "245",
  "258",
  "352",
  "353",
  "359",
  "380",
  "385",
  "420",
  "421",
  "995",
];
/**
 * An international prefix before a grouped number: `+` and one of PHONE_CODES,
 * or 00351 (00 and another code reads as a document number: 0034, 001), as a
 * word of its own: after the line's start or any sign but a letter or digit (a
 * space, `(`, a quote, `tel:`).
 */
const PHONE_PREFIX = new RegExp(
  `(?:^|[^\\w+])(?:\\+(?:${PHONE_CODES.join("|")})|00351)\\)?[ \\u00A0.-]?$`,
);
/** Screenshots above this size are refused: the PWA works offline on cheap phones. */
export const MAX_MEDIA_BYTES = 500 * 1024;

/** The tax year of a file under `rules/<year>/`. */
const ruleYearOf = (path: string): string | undefined => /\/rules\/(\d{4})\//.exec(path)?.[1];

/** The rule file a fixture file (`<rule>.test.yaml`) belongs to. */
const ruleOfTest = (path: string): string => path.replace(/\.test\.yaml$/, ".yaml");

/** A rule handler's expressions with their paths: `when`, then each update's `key` and `add`. */
function handlerExpressions(
  handler: NonNullable<RuleFile["on_event"]>[number],
  index: number,
): [DataPath, unknown][] {
  return [
    [["on_event", index, "when"], handler.when],
    ...ledgerUpdates(handler).flatMap(({ update, path }): [DataPath, unknown][] => [
      [["on_event", index, ...path, "key"], update.key],
      [["on_event", index, ...path, "add"], update.add],
    ]),
  ];
}

/** The English keys a strings file must hold (with the error if one is missing), and those it may hold. */
interface KeySpec {
  required: Map<string, { message: string; where: Where }>;
  optional: Set<string>;
  /** Keys under these prefixes belong to a file that broke its schema: not reported as unknown. */
  unchecked?: string[];
  /** Keys whose ICU arguments the caller checks itself; every other key may have none. */
  ownArguments?: (key: string) => boolean;
  /** The bundle records this file's stale keys, so the app shows English for them (tasks only). */
  fallsBack?: boolean;
}

export interface Summary {
  countries: string[];
  tasks: number;
  steps: number;
  events: number;
  rules: number;
  /** Rule fixture cases replayed. */
  fixtureCases: number;
  glossaryTerms: number;
  placeholders: number;
}

export interface CheckResult {
  content: Content;
  findings: Findings;
  summary: Summary;
}

/** Runs every check over `<root>/content`. Errors fail `content:check`; warnings do not. */
export function checkContent(root: string): CheckResult {
  const findings = new Findings();
  const content = loadContent(root, findings);
  const summary: Summary = {
    countries: content.countries.map((country) => country.id),
    tasks: 0,
    steps: 0,
    events: 0,
    rules: 0,
    fixtureCases: 0,
    glossaryTerms: 0,
    placeholders: 0,
  };
  const taskIds = new Set(
    content.countries.flatMap((country) => country.tasks.map((task) => task.id)),
  );
  for (const country of content.countries) {
    new CountryChecker(root, country, taskIds, findings, summary).run();
  }
  return { content, findings, summary };
}

class CountryChecker {
  private readonly examples = new Set<string>();
  private readonly shots = new Map<string, string>();
  private readonly ruleIds: Set<string>;
  /** Ledgers some valid rule of the country writes: the only ones `ledger` may read. */
  private readonly ledgers: Set<string>;
  private placeholders = 0;

  private readonly root: string;
  private readonly country: CountryContent;
  private readonly taskIds: Set<string>;
  private readonly findings: Findings;
  private readonly summary: Summary;

  constructor(
    root: string,
    country: CountryContent,
    taskIds: Set<string>,
    findings: Findings,
    summary: Summary,
  ) {
    this.root = root;
    this.country = country;
    this.taskIds = taskIds;
    this.findings = findings;
    this.summary = summary;
    this.ruleIds = new Set(
      country.rules.map((rule) => (rule.file.data as { id?: string } | null)?.id ?? ""),
    );
    this.ledgers = new Set(
      country.rules.flatMap((rule) =>
        !rule.valid
          ? []
          : (rule.file.data.on_event ?? []).flatMap((handler) =>
              ledgerUpdates(handler).map(({ update }) => update.ledger),
            ),
      ),
    );
  }

  run(): void {
    const { country, findings, summary } = this;
    this.checkCountryFile();
    this.checkGlossary();
    this.checkEvents();
    for (const task of country.tasks) this.checkTask(task);
    this.checkRules();
    const verifyMarkers = this.scanText();
    // The shot list is generated from valid content only: fix the rest first.
    const prefix = `${country.dir}/`;
    if (!findings.errors.some((error) => error.file?.startsWith(prefix))) {
      this.checkShotList();
      this.runRuleTests();
    }

    if (this.placeholders > 0) {
      findings.warning(
        `${this.placeholders} placeholder screenshot(s) still to replace with real ones (see ${country.dir}/${SHOT_LIST})`,
        { file: country.dir },
      );
    }
    if (verifyMarkers > 0) {
      findings.warning(
        `${verifyMarkers} fact(s) marked [VERIFY] still to check against official sources`,
        { file: country.dir },
      );
    }
    summary.tasks += country.tasks.length;
    summary.events += country.events.size;
    summary.rules += country.rules.length;
    summary.placeholders += this.placeholders;
    if (country.glossary?.valid) {
      summary.glossaryTerms += Object.keys(country.glossary.file.data.terms).length;
    }
  }

  // --- country.yaml -------------------------------------------------------

  private checkCountryFile(): void {
    const { country, findings } = this;
    if (!country.country) {
      findings.error("missing country.yaml", { file: country.dir });
      return;
    }
    if (!country.country.valid) return;
    const { file } = country.country;
    const data = file.data;
    if (data.id !== country.id) {
      findings.error(
        `id "${data.id}" must equal the folder name "${country.id}"`,
        at(file, ["id"]),
      );
    }
    data.locales.forEach((locale, index) => {
      if (!isPilotLocale(locale)) {
        findings.error(`locale "${locale}" is not a pilot locale`, at(file, ["locales", index]));
      }
    });
    if (!data.locales.includes(data.default_locale)) {
      findings.error(
        `default_locale "${data.default_locale}" is not in locales`,
        at(file, ["default_locale"]),
      );
    }
  }

  // --- glossary -----------------------------------------------------------

  private checkGlossary(): void {
    const { country, findings } = this;
    const glossary = country.glossary;
    if (!glossary) {
      findings.error("missing glossary/terms.yaml", { file: country.dir });
      return;
    }
    if (!glossary.valid) return;
    const { file } = glossary;
    const sources = this.uniqueIds(file, ["sources"], file.data.sources, "source");
    for (const [id, term] of Object.entries(file.data.terms)) {
      if (!sources.has(term.source)) {
        findings.error(
          `glossary term "${id}" cites source "${term.source}", which glossary/terms.yaml does not declare`,
          at(file, ["terms", id, "source"]),
        );
      }
      if (term.example) this.examples.add(term.example);
    }

    const required = new Map(
      Object.keys(file.data.terms).map((key) => [
        key,
        {
          message: `glossary term "${key}" has no English explanation`,
          where: at(file, ["terms", key], { key: true }),
        },
      ]),
    );
    this.checkEnglishAndTranslations(country.glossaryStrings, `${country.dir}/glossary`, {
      required,
      optional: new Set(),
    });
  }

  // --- events -------------------------------------------------------------

  private checkEvents(): void {
    const { country, findings } = this;
    const keys: KeySpec = { required: new Map(), optional: new Set(), unchecked: [] };
    for (const [name, event] of country.events) {
      if (!event.valid) {
        // It cannot say which strings it needs: leave its keys alone.
        keys.unchecked?.push(`${name}.`);
        continue;
      }
      const { file } = event;
      const { data } = file;
      if (data.id !== name) {
        findings.error(`id "${data.id}" must equal the file name "${name}"`, at(file, ["id"]));
      }
      keys.required.set(`${data.id}.title`, {
        message: `event "${data.id}" has no English title`,
        where: at(file, ["id"]),
      });
      for (const [field, spec] of Object.entries(data.fields)) {
        keys.required.set(`${data.id}.fields.${field}.question`, {
          message: `event "${data.id}" field "${field}" has no English question`,
          where: at(file, ["fields", field], { key: true }),
        });
        keys.optional.add(`${data.id}.fields.${field}.help`);
        for (const value of spec.values ?? []) {
          keys.required.set(`${data.id}.fields.${field}.values.${value}`, {
            message: `event "${data.id}" field "${field}" value "${value}" has no English label`,
            where: at(file, ["fields", field, "values"]),
          });
        }
        if (
          spec.default !== undefined &&
          spec.values &&
          !spec.values.includes(String(spec.default))
        ) {
          findings.error(
            `default "${String(spec.default)}" is not one of the field's values`,
            at(file, ["fields", field, "default"]),
          );
        }
      }
    }
    if (country.events.size === 0) return;
    this.checkEnglishAndTranslations(country.eventStrings, `${country.dir}/events/strings`, keys);
  }

  // --- tasks --------------------------------------------------------------

  private checkTask(task: TaskContent): void {
    const { country, findings } = this;
    const { id } = task;
    for (const [name, loaded] of [
      ["task.yaml", task.task],
      ["instruction.yaml", task.instruction],
      ["strings/en.yaml", task.strings.get(SOURCE_LOCALE)],
    ] as const) {
      if (!loaded) findings.error(`task ${id} has no ${name}`, { file: task.dir });
    }
    if (!task.task?.valid) return;
    const taskFile = task.task.file;
    const data = taskFile.data;
    if (data.id !== id) {
      findings.error(`id "${data.id}" must be "${id}" (<country>.<folder>)`, at(taskFile, ["id"]));
    }
    if (data.country !== country.id) {
      findings.error(
        `country "${data.country}" must be "${country.id}"`,
        at(taskFile, ["country"]),
      );
    }
    const states = this.uniqueIds(taskFile, ["states"], data.states, "state");
    const actions = this.uniqueIds(taskFile, ["actions"], data.actions, "action");
    const sources = this.uniqueIds(taskFile, ["sources"], data.sources, "source");
    data.actions.forEach((action, index) => {
      if (action.sets !== undefined && !states.has(action.sets)) {
        findings.error(
          `action "${action.id}" sets unknown state "${action.sets}"`,
          at(taskFile, ["actions", index, "sets"]),
        );
      }
    });
    if (!data.states.some((state) => state.terminal)) {
      findings.error("a task needs at least one terminal state", at(taskFile, ["states"]));
    }
    this.checkTrigger(taskFile, data);
    if (data.due && !this.ruleIds.has(data.due.rule)) {
      findings.warning(
        `due.rule "${data.due.rule}" does not resolve to a rule yet: the task has no due date until it does`,
        at(taskFile, ["due", "rule"]),
      );
    } else if (data.due) {
      // Replay reads the version of the event's tax year, so every year's version needs `due`,
      // and a year with rules but no version gives that year's instances no due date. A warning:
      // a new year's rules may arrive one file at a time.
      const years = new Set(this.country.rules.flatMap((rule) => ruleYearOf(rule.file.path) ?? []));
      for (const rule of this.country.rules) {
        if ((rule.file.data as { id?: string } | null)?.id !== data.due.rule) continue;
        years.delete(ruleYearOf(rule.file.path) ?? "");
        if (!rule.valid || rule.file.data.due !== undefined) continue;
        findings.error(
          `due.rule "${data.due.rule}" is not a deadline rule in ${rule.file.data.tax_year}: ${rule.file.path} has no due expression`,
          at(taskFile, ["due", "rule"]),
        );
      }
      for (const year of [...years].sort()) {
        findings.warning(
          `due.rule "${data.due.rule}" has no version for ${year}: ${id}'s instances of ${year} get no due date until it does`,
          at(taskFile, ["due", "rule"]),
        );
      }
    }
    this.checkExpression(taskFile, ["applies_when"], data.applies_when, this.scope());
    this.checkExpression(taskFile, ["trigger", "when"], data.trigger?.when, this.scope("event"));

    const instruction = task.instruction?.valid ? task.instruction.file : undefined;
    if (!instruction) return;
    // The event a variant's `when` reads: null when the task has no trigger,
    // undefined when the trigger's event is unknown or broken (reported above).
    const trigger = data.trigger ? this.country.events.get(data.trigger.event) : undefined;
    const event = !data.trigger ? null : trigger?.valid ? trigger.file.data : undefined;
    this.checkInstruction(task, id, instruction, actions, sources, event);
    const english = task.strings.get(SOURCE_LOCALE);
    if (english?.valid) this.checkTaskStrings(task, id, taskFile, instruction, english.file);
  }

  private checkTrigger(file: YamlFile<TaskFile>, data: TaskFile): void {
    if (!data.trigger) return;
    const event = this.country.events.get(data.trigger.event);
    if (!event) {
      this.findings.error(
        `trigger.event "${data.trigger.event}" is not an event of ${this.country.id} (events/${data.trigger.event}.yaml)`,
        at(file, ["trigger", "event"]),
      );
      return;
    }
    if (!event.valid) return;
    this.checkEventVars(file, ["trigger", "when"], data.trigger.when, event.file.data);
  }

  /** `event` null: nothing gives the logic an event, so any `event.*` it reads is undefined. */
  private checkEventVars(
    file: YamlFile,
    path: DataPath,
    logic: unknown,
    event: EventFile | null,
  ): void {
    for (const field of eventVariables(logic)) {
      if (event === null) {
        this.findings.error(
          `event.${field} is read, but the task has no trigger event to read it from`,
          at(file, path),
        );
      } else if (!(field in event.fields)) {
        this.findings.error(`event.${field} is not a field of event "${event.id}"`, at(file, path));
      }
    }
  }

  private checkInstruction(
    task: TaskContent,
    taskId: string,
    file: YamlFile<InstructionFile>,
    actions: Set<string>,
    sources: Set<string>,
    event: EventFile | null | undefined,
  ): void {
    const { country, findings } = this;
    const data = file.data;
    if (data.task !== taskId) {
      findings.error(`task "${data.task}" must be "${taskId}"`, at(file, ["task"]));
    }
    const portals = country.country?.valid ? country.country.file.data.portals : undefined;
    if (portals && !(data.portal in portals)) {
      findings.error(
        `portal "${data.portal}" is not a portal of ${country.id} (country.yaml)`,
        at(file, ["portal"]),
      );
    }
    this.uniqueIds(
      file,
      ["before_you_start"],
      data.before_you_start ?? [],
      "before-you-start item",
    );
    const steps = this.uniqueIds(file, ["steps"], data.steps, "step");
    this.summary.steps += data.steps.length;
    const terms = new Set(
      country.glossary?.valid ? Object.keys(country.glossary.file.data.terms) : [],
    );
    const files = new Map<string, string>();

    data.steps.forEach((step, index) => {
      const path = ["steps", index] as const;
      const name = `step "${step.id}"`;
      this.uniqueIds(file, [...path, "branches"], step.branches ?? [], "branch");
      this.uniqueIds(file, [...path, "variants"], step.variants ?? [], "variant");
      // A variant reads the same event as the task's trigger: a field it
      // does not have, or no trigger at all, makes the variant never match.
      if (event !== undefined) {
        step.variants?.forEach((variant, v) => {
          this.checkEventVars(file, [...path, "variants", v, "when"], variant.when, event);
        });
      }
      // Which event fields it reads is checked just above; here, the rest.
      step.variants?.forEach((variant, v) => {
        this.checkExpression(
          file,
          [...path, "variants", v, "when"],
          variant.when,
          this.scope("event"),
        );
      });
      step.branches?.forEach((branch, b) => {
        if (
          branch.goto_step !== undefined &&
          (!steps.has(branch.goto_step) || branch.goto_step === step.id)
        ) {
          findings.error(
            `${name} branch "${branch.id}" goes to unknown step "${branch.goto_step}"`,
            at(file, [...path, "branches", b, "goto_step"]),
          );
        }
        if (branch.goto_task !== undefined && !this.taskIds.has(branch.goto_task)) {
          findings.error(
            `${name} branch "${branch.id}" goes to unknown task "${branch.goto_task}"`,
            at(file, [...path, "branches", b, "goto_task"]),
          );
        }
      });
      if (step.completes_with !== undefined && !actions.has(step.completes_with)) {
        findings.error(
          `${name} completes with unknown action "${step.completes_with}"`,
          at(file, [...path, "completes_with"]),
        );
      }
      step.glossary?.forEach((term, g) => {
        if (!terms.has(term)) {
          findings.error(
            `${name} cites unknown glossary term "${term}"`,
            at(file, [...path, "glossary", g]),
          );
        }
      });
      step.sources?.forEach((source, s) => {
        if (!sources.has(source)) {
          findings.error(
            `${name} cites source "${source}", which task.yaml does not declare`,
            at(file, [...path, "sources", s]),
          );
        }
      });
      const changesScreen = (SCREEN_CHANGING_KINDS as readonly string[]).includes(step.kind);
      if (changesScreen && !step.screenshot) {
        findings.error(
          `${name} (${step.kind}) changes the screen and needs a screenshot`,
          at(file, [...path, "kind"]),
        );
      }
      if (step.kind === "navigate" && !step.checkpoint) {
        findings.error(
          `${name} navigates and needs "checkpoint: true"`,
          at(file, [...path, "kind"]),
        );
      }
      if (step.screenshot) {
        this.checkScreenshot(
          task,
          taskId,
          file,
          step.id,
          step.screenshot,
          [...path, "screenshot"],
          files,
        );
      }
    });
  }

  private checkScreenshot(
    task: TaskContent,
    taskId: string,
    file: YamlFile<InstructionFile>,
    stepId: string,
    shot: Screenshot,
    path: DataPath,
    files: Map<string, string>,
  ): void {
    const { findings } = this;
    const name = `step "${stepId}"`;
    if (shot.status === "placeholder") this.placeholders += 1;

    if (!shot.shot.startsWith(`${taskId}/`)) {
      findings.error(
        `${name} shot "${shot.shot}" must start with "${taskId}/"`,
        at(file, [...path, "shot"]),
      );
    }
    const seen = this.shots.get(shot.shot);
    if (seen)
      findings.error(`shot "${shot.shot}" is already used by ${seen}`, at(file, [...path, "shot"]));
    else this.shots.set(shot.shot, `${taskId} ${name}`);

    const other = files.get(shot.file);
    if (other) {
      findings.error(
        `${name} reuses ${shot.file} of step "${other}": each step has its own`,
        at(file, [...path, "file"]),
      );
    } else files.set(shot.file, stepId);

    const isSvg = shot.file.endsWith(".svg");
    if (shot.status === "placeholder" && !isSvg) {
      findings.error(
        `${name}: a placeholder screenshot is an .svg card`,
        at(file, [...path, "file"]),
      );
    }
    if (shot.status === "real" && isSvg) {
      findings.error(`${name}: a real screenshot is a .png or .webp`, at(file, [...path, "file"]));
    }
    const absolute = join(this.root, task.dir, shot.file);
    if (!existsSync(absolute)) {
      findings.error(
        `${name}: ${task.dir}/${shot.file} does not exist${shot.status === "placeholder" ? " (run `pnpm content:shotlist --placeholders`)" : ""}`,
        at(file, [...path, "file"]),
      );
    } else if (statSync(absolute).size > MAX_MEDIA_BYTES) {
      findings.error(
        `${name}: ${shot.file} is larger than ${MAX_MEDIA_BYTES / 1024} KB`,
        at(file, [...path, "file"]),
      );
    }
  }

  private checkTaskStrings(
    task: TaskContent,
    taskId: string,
    taskFile: YamlFile<TaskFile>,
    instruction: YamlFile<InstructionFile>,
    english: YamlFile<StringsFile>,
  ): void {
    const required: KeySpec["required"] = new Map();
    const optional = new Set<string>(["task.description"]);
    const need = (key: string, message: string, where: Where) =>
      required.set(key, { message: `task ${taskId}: ${message}`, where });

    need("task.title", "no English title (task.title)", at(taskFile, ["id"]));
    need("task.summary", "no English summary (task.summary)", at(taskFile, ["id"]));
    taskFile.data.actions.forEach((action, index) => {
      need(
        `actions.${action.id}.label`,
        `action "${action.id}" has no English label`,
        at(taskFile, ["actions", index]),
      );
      optional.add(`actions.${action.id}.description`);
    });
    const data = instruction.data;
    data.before_you_start?.forEach((item, index) =>
      need(
        `before_you_start.${item.id}`,
        `before-you-start item "${item.id}" has no English text`,
        at(instruction, ["before_you_start", index]),
      ),
    );
    data.steps.forEach((step, index) => {
      const base = `steps.${step.id}`;
      const where = at(instruction, ["steps", index]);
      need(`${base}.title`, `step "${step.id}" has no English title (${base}.title)`, where);
      optional.add(`${base}.body`);
      if (step.checkpoint) {
        need(
          `${base}.checkpoint`,
          `step "${step.id}" has checkpoint: true but no English checkpoint text`,
          where,
        );
      }
      if (step.ui_label_pt) {
        need(
          `${base}.ui_label`,
          `step "${step.id}" has ui_label_pt but no English translation of it (${base}.ui_label)`,
          where,
        );
      }
      step.branches?.forEach((branch, b) => {
        const branchWhere = at(instruction, ["steps", index, "branches", b]);
        need(
          `${base}.branches.${branch.id}.label`,
          `step "${step.id}" branch "${branch.id}" has no English label`,
          branchWhere,
        );
        if (branch.goto_step === undefined && branch.goto_task === undefined) {
          need(
            `${base}.branches.${branch.id}.body`,
            `step "${step.id}" branch "${branch.id}" goes nowhere, so it needs an English explanation (body)`,
            branchWhere,
          );
        } else optional.add(`${base}.branches.${branch.id}.body`);
      });
      for (const variant of step.variants ?? []) {
        for (const part of ["title", "body", "checkpoint"])
          optional.add(`${base}.variants.${variant.id}.${part}`);
      }
    });

    this.checkEnglishAndTranslations(task.strings, `${task.dir}/strings`, {
      required,
      optional,
      ownArguments: (key) => key.startsWith("steps."),
      fallsBack: true,
    });

    // A variant must change something; ICU arguments must exist for their step.
    const flat = flattenStrings(english.data);
    data.steps.forEach((step, index) => {
      for (const variant of step.variants ?? []) {
        const prefix = `steps.${step.id}.variants.${variant.id}.`;
        if (![...flat.keys()].some((key) => key.startsWith(prefix))) {
          this.findings.error(
            `task ${taskId}: step "${step.id}" variant "${variant.id}" has no English text`,
            at(instruction, ["steps", index]),
          );
        }
      }
      const allowedArgs = new Set(step.ui_label_pt ? ["ui_label"] : []);
      for (const [key, text] of flat) {
        if (!key.startsWith(`steps.${step.id}.`)) continue;
        for (const argument of icuArguments(text)) {
          if (!allowedArgs.has(argument)) {
            this.findings.error(
              `task ${taskId}: {${argument}} in ${key} is not defined for step "${step.id}"${argument === "ui_label" ? " (it has no ui_label_pt)" : ""}`,
              at(english, key.split(".")),
            );
          }
        }
      }
    });
  }

  // --- rules --------------------------------------------------------------

  private checkRules(): void {
    const { country, findings } = this;
    // The bundle keys rules by tax year and id, so a second file with the
    // same id in the same year would silently replace the first. The same id
    // in another year is that rule's version for that year.
    const seen = new Map<string, string>();
    for (const rule of country.rules) {
      if (!rule.valid) continue;
      const { file } = rule;
      const data = file.data;
      const key = `${data.tax_year}/${data.id}`;
      const first = seen.get(key);
      if (first !== undefined) {
        findings.error(
          `rule id "${data.id}" is already used for tax year ${data.tax_year} by ${first}`,
          at(file, ["id"]),
        );
      } else {
        seen.set(key, file.path);
      }
      const year = ruleYearOf(file.path);
      if (data.country !== country.id) {
        findings.error(`country "${data.country}" must be "${country.id}"`, at(file, ["country"]));
      }
      if (!data.id.startsWith(`${country.id}.`)) {
        findings.error(`id "${data.id}" must start with "${country.id}."`, at(file, ["id"]));
      }
      if (year && String(data.tax_year) !== year) {
        findings.error(
          `tax_year ${data.tax_year} must match the folder rules/${year}`,
          at(file, ["tax_year"]),
        );
      }
      const sources = this.uniqueIds(file, ["sources"], data.sources ?? [], "source");
      for (const [name, param] of Object.entries(data.params ?? {})) {
        if (!sources.has(param.source)) {
          findings.error(
            `param "${name}" cites source "${param.source}", which the rule does not declare`,
            at(file, ["params", name, "source"]),
          );
        }
      }
      data.on_event?.forEach((handler, index) => {
        const event = country.events.get(handler.event);
        if (!event) {
          findings.error(
            `on_event "${handler.event}" is not an event of ${country.id}`,
            at(file, ["on_event", index, "event"]),
          );
        } else if (event.valid) {
          for (const [path, logic] of handlerExpressions(handler, index)) {
            this.checkEventVars(file, path, logic, event.file.data);
          }
        }
      });
      // Tasks a rule schedules may be written after it (M7): a warning, as
      // for a task whose deadline rule does not exist yet.
      data.schedules?.forEach((schedule, index) => {
        if (!this.taskIds.has(schedule.task)) {
          findings.warning(
            `schedule's task "${schedule.task}" does not resolve to a task yet (tasks arrive in M7)`,
            at(file, ["schedules", index, "task"]),
          );
        }
      });
      data.alerts?.forEach((alert, index) => {
        if (alert.creates_task !== undefined && !this.taskIds.has(alert.creates_task)) {
          findings.warning(
            `alert "${alert.id}" creates task "${alert.creates_task}", which does not resolve to a task yet (tasks arrive in M7)`,
            at(file, ["alerts", index, "creates_task"]),
          );
        }
      });
      this.checkRuleExpressions(file, data);
    }
    this.checkRuleStrings();
    this.checkRuleTests();
  }

  /** Every expression of a rule, with the data available where it sits (AC4 of #5). */
  private checkRuleExpressions(file: YamlFile<RuleFile>, data: RuleFile): void {
    const params = new Set(Object.keys(data.params ?? {}));
    const scope = (...roots: Root[]): CheckScope => ({
      ...this.scope("params", ...roots),
      params,
    });
    const check = (path: DataPath, logic: unknown, inScope: CheckScope) =>
      this.checkExpression(file, path, logic, inScope);

    check(["applies_when"], data.applies_when, scope());
    data.on_event?.forEach((handler, index) => {
      for (const [path, logic] of handlerExpressions(handler, index)) {
        check(path, logic, scope("event"));
      }
    });
    data.schedules?.forEach((schedule, index) => {
      check(["schedules", index, "due"], schedule.due, scope("period"));
      check(["schedules", index, "skip_when"], schedule.skip_when, scope("period"));
      for (const [name, logic] of Object.entries(schedule.prefill ?? {})) {
        check(["schedules", index, "prefill", name], logic, scope("period"));
      }
    });
    data.alerts?.forEach((alert, index) => check(["alerts", index, "when"], alert.when, scope()));
    check(["due"], data.due, scope("event"));
  }

  /** The data an expression may read: the profile, these roots, and the country's ledgers. */
  private scope(...roots: Root[]): CheckScope {
    return { roots: new Set<Root>(["profile", ...roots]), ledgers: this.ledgers };
  }

  /** Reports each problem the rules engine finds in an expression, at its line. */
  private checkExpression(file: YamlFile, path: DataPath, logic: unknown, scope: CheckScope): void {
    if (logic === undefined) return;
    for (const problem of checkLogic(logic, scope)) {
      this.findings.error(
        `${formatPath(path)}: ${problem.message}`,
        at(file, [...path, ...problem.path]),
      );
    }
  }

  /** English must give every alert a title and a body; translations are compared as for tasks. */
  private checkRuleStrings(): void {
    const { country } = this;
    const years = new Set([...country.ruleStrings.keys()]);
    for (const rule of country.rules) {
      const year = ruleYearOf(rule.file.path);
      if (year) years.add(year);
    }
    for (const year of [...years].sort()) {
      const keys: KeySpec = { required: new Map(), optional: new Set(), unchecked: [] };
      for (const rule of country.rules) {
        if (ruleYearOf(rule.file.path) !== year) continue;
        const data = rule.file.data as Partial<RuleFile> | null;
        if (!rule.valid) {
          if (typeof data?.id === "string") keys.unchecked?.push(`${data.id}.`);
          continue;
        }
        rule.file.data.alerts?.forEach((alert, index) => {
          for (const part of ["title", "body"]) {
            keys.required.set(`${rule.file.data.id}.alerts.${alert.id}.${part}`, {
              message: `alert "${alert.id}" of ${rule.file.data.id} has no English ${part}`,
              where: at(rule.file, ["alerts", index, "id"]),
            });
          }
        });
      }
      this.checkEnglishAndTranslations(
        country.ruleStrings.get(year) ?? new Map(),
        `${country.dir}/rules/${year}/strings`,
        keys,
      );
    }
  }

  /** Every rule has a fixture file next to it, and every fixture file a rule (AC3 of #5). */
  private checkRuleTests(): void {
    const { country, findings } = this;
    const tests = new Set(country.ruleTests.map((test) => test.file.path));
    const rules = new Set(country.rules.map((rule) => rule.file.path));
    for (const rule of country.rules) {
      const expected = rule.file.path.replace(/\.yaml$/, ".test.yaml");
      if (!tests.has(expected)) {
        findings.error(
          `the rule has no fixture tests: add ${expected.split("/").at(-1) ?? expected} next to it (docs/rules-format.md §6)`,
          { file: rule.file.path, line: 1 },
        );
      }
    }
    for (const test of country.ruleTests) {
      const rule = ruleOfTest(test.file.path);
      if (!rules.has(rule)) {
        findings.error(`fixture file without a rule: ${rule} does not exist`, {
          file: test.file.path,
          line: 1,
        });
      }
    }
  }

  /**
   * Replays every fixture case with the country's whole content and compares
   * what the case lists (AC1, AC2 of #5). Runs only on content without
   * errors: the bundle leaves broken files out, so a replay would mislead.
   */
  private runRuleTests(): void {
    const { country, findings } = this;
    const content = buildCountryBundle(country) as unknown as EngineContent;
    for (const test of country.ruleTests) {
      if (!test.valid) continue;
      const ruleId = country.rules.find((rule) => rule.file.path === ruleOfTest(test.file.path))
        ?.file.data.id;
      test.file.data.forEach((testCase, index) => {
        this.summary.fixtureCases += 1;
        const result = replay({
          content,
          profile: testCase.profile ?? {},
          events: testCase.events,
          today: testCase.today,
        });
        for (const mismatch of compareCase(testCase, result, ruleId)) {
          findings.error(
            `case "${testCase.name}": ${mismatch.message}`,
            at(test.file, [index, ...mismatch.path]),
          );
        }
      });
    }
  }

  // --- shared -------------------------------------------------------------

  /**
   * English must hold every required key and nothing unknown (errors).
   * Translations are compared key by key with English (warnings: decision C10,
   * the app falls back to English).
   */
  private checkEnglishAndTranslations(
    strings: Map<string, Loaded<StringsFile>>,
    dir: string,
    spec: KeySpec,
  ): void {
    const { findings } = this;
    const english = strings.get(SOURCE_LOCALE);
    if (!english) {
      if (spec.required.size > 0)
        findings.error(`missing ${dir}/${SOURCE_LOCALE}.yaml`, { file: dir });
      return;
    }
    if (!english.valid) return;
    const file = english.file;
    for (const key of META_KEYS) {
      if (key in file.data)
        findings.error(`English is the source: it has no ${key}`, at(file, [key], { key: true }));
    }
    const flat = flattenStrings(file.data);
    for (const [key, missing] of spec.required) {
      if (!flat.has(key)) findings.error(missing.message, missing.where);
    }
    for (const key of flat.keys()) {
      const known = spec.required.has(key) || spec.optional.has(key);
      if (!known && !spec.unchecked?.some((prefix) => key.startsWith(prefix))) {
        findings.error(
          `unknown key ${key}: nothing in the content uses it`,
          at(file, key.split("."), { key: true }),
        );
      }
    }
    // Arguments: the app fills in only those a key's text is given (a step's
    // {ui_label}); any other it shows as written.
    for (const [key, text] of flat) {
      if (spec.ownArguments?.(key)) continue;
      for (const argument of icuArguments(text)) {
        findings.error(
          `{${argument}} in ${key} is not defined: only a step's texts take arguments`,
          at(file, key.split(".")),
        );
      }
    }
    for (const [locale, translation] of strings) {
      if (locale === SOURCE_LOCALE) continue;
      const tfile = translation.file;
      if (!isPilotLocale(locale)) {
        findings.error(`"${locale}" is not a pilot locale`, { file: tfile.path });
        continue;
      }
      const locales = this.country.country?.valid
        ? this.country.country.file.data.locales
        : undefined;
      if (locales && !locales.includes(locale)) {
        findings.error(
          `"${locale}" is not among the locales of ${this.country.id} (country.yaml)`,
          { file: tfile.path },
        );
        continue;
      }
      if (!translation.valid) continue;
      if (!("_meta" in tfile.data)) {
        findings.error("a translation needs _meta (source, status, reviewed_by)", at(tfile));
      }
      const state = classifyTranslation(file.data, tfile.data);
      // A translation may only use the arguments its English text uses: the
      // app fills in those, and shows any other as written. Where the bundle
      // records stale keys (task strings), a stale or orphan key is not shown
      // (English is), so it is only warned about below.
      const unshown = new Set(spec.fallsBack ? [...state.stale, ...state.orphan] : []);
      for (const [key, text] of flattenStrings(tfile.data)) {
        if (unshown.has(key)) continue;
        const allowed = new Set(icuArguments(flat.get(key) ?? ""));
        for (const argument of icuArguments(text)) {
          if (!allowed.has(argument)) {
            findings.error(
              `${locale}: {${argument}} in ${key} is not in its English text`,
              at(tfile, key.split(".")),
            );
          }
        }
      }
      const hashes = (tfile.data["_hashes"] ?? {}) as Record<string, string>;
      for (const key of state.stale) {
        findings.warning(
          Object.hasOwn(hashes, key)
            ? `${locale}: ${key} is stale (its English text changed since it was translated)`
            : `${locale}: ${key} has no recorded hash in _hashes, so it counts as stale`,
          at(tfile, key.split(".")),
        );
      }
      for (const key of state.missing) {
        findings.warning(`${locale}: ${key} is missing (English is shown instead)`, at(tfile));
      }
      for (const key of state.orphan) {
        findings.warning(
          `${locale}: ${key} is no longer in English`,
          at(tfile, key.split("."), { key: true }),
        );
      }
    }
  }

  /** Reports duplicate ids in a list and returns the set of ids. */
  private uniqueIds(
    file: YamlFile,
    path: DataPath,
    items: readonly { id: string }[],
    what: string,
  ): Set<string> {
    const ids = new Set<string>();
    items.forEach((item, index) => {
      if (ids.has(item.id))
        this.findings.error(`duplicate ${what} id "${item.id}"`, at(file, [...path, index, "id"]));
      ids.add(item.id);
    });
    return ids;
  }

  /**
   * One pass over the text of every file: every 9- or 11-digit number must be
   * a fake example from the glossary (no real NIF/NISS). Returns the number of
   * [VERIFY] markers.
   */
  private scanText(): number {
    let verifyMarkers = 0;
    for (const file of this.allFiles()) {
      verifyMarkers += file.text.match(/\[VERIFY\]/g)?.length ?? 0;
      file.text.split("\n").forEach((line, index) => {
        // 9 or 11 digits, written together or in groups of three (NIF
        // 123 456 789, NISS 123 456 789 01). Sentence punctuation after it
        // does not hide it; a digit run that is part of a longer or decimal
        // number is not one. Grouped, it counts only with a valid check
        // digit, since phone numbers are written the same way (300 502 502).
        // Matches overlap; one taken as an example (or refused) ends where
        // the next number may start: a window inside it would read a number
        // that is not there (999 999 990 101 → 999990101). A window inside a
        // phone or code is still read, so a longer number that only starts
        // like one does not hide a NIF (+351 100 245 678 901).
        let skipUntil = 0;
        for (const match of line.matchAll(NUMBER_LIKE_NIF)) {
          if (match.index < skipUntil) continue;
          const raw = match[1] ?? "";
          const end = match.index + raw.length;
          const before = line.slice(0, match.index);
          const after = line.slice(end);
          // A comma joins a list of NIFs (245678901,123 456 789); next to any
          // other digit run it is a decimal comma (0,123456789; 245678901,50).
          if (/\d,$/.test(before) && !NIF_BEFORE_COMMA.test(before)) continue;
          if (/^,\d/.test(after) && !NIF_AFTER_COMMA.test(after)) continue;
          const separator = match[2] ?? "";
          const grouped = separator !== "";
          // Grouped, a full stop or hyphen joining it to another digit makes
          // it part of a longer code (PT-2025-123-456-789, 217-206-700-0123,
          // 217 206 700-1), and an international prefix a phone number
          // (+351 217 206 700, 00351 …, (+351) …; or the match starts with
          // Portugal's prefix: +351 217 207 000), see PHONE_PREFIX. A number next to
          // it after a space is separate (Passo 2 123 456 789; 123 456 789
          // 100 vezes), as is every space-grouped number around it: they
          // cannot be told apart, and a real NIF must not ship.
          // After a bare `+` the match starts with the country code. Any code
          // other than Portugal's is read as a NIF or NISS, whatever joins its
          // groups. With 351 the match is a phone when it holds nine digits (351 and
          // the phone's first two groups), the phone's last group follows
          // it through the match's separator, and neither a digit nor another
          // group of three or more digits through that separator comes after
          // (+351 217 207 000; +351 217 207 000-123 and +351 234 500 912-345,
          // the part after the hyphen being another number); otherwise
          // (+351 234 500 912 345, +351 217 207 000123, +351 217 207 00 123)
          // it is read as a NIF or NISS.
          const afterPlus = grouped && /(?:^|[^\w+])\+$/.test(before);
          if (afterPlus) {
            const phone =
              raw.startsWith("351") &&
              raw.replace(/\D/g, "").length === 9 &&
              lastPhoneGroup(after, separator);
            if (phone) continue;
          } else if (grouped) {
            const code = /\d[.-]$/.test(before) || /^[.-]\d/.test(after);
            if (code || PHONE_PREFIX.test(before)) continue;
          }
          let number = raw.replace(/\D/g, "");
          if (this.examples.has(number)) {
            skipUntil = end;
            continue;
          }
          // "NIF 999 999 990 15 days": a NIF and a number, unless it is a valid NISS.
          if (grouped && number.length === 11) {
            const nif = number.slice(0, 9);
            if (this.examples.has(nif)) {
              skipUntil = end - 3;
              continue;
            }
            if (!isNiss(number)) number = nif;
          }
          if (grouped && !(number.length === 9 ? isNif(number) : isNiss(number))) continue;
          skipUntil = end;
          this.findings.error(
            `${number} looks like a NIF or NISS but is not a fake example from glossary/terms.yaml${grouped && number.length === 9 ? (afterPlus ? (raw.startsWith("351") ? " (a phone number? after +351 write its nine digits in three groups with one separator and no further group of three or more digits after them: +351 217 207 000)" : " (a phone number? after a country code other than 351, group its digits otherwise: +420 24 567 12 34)") : " (a phone number? write it with its international prefix, such as +351; a country code not taken yet goes into PHONE_CODES in check.ts)") : ""}`,
            { file: file.path, line: index + 1 },
          );
        }
      });
    }
    return verifyMarkers;
  }

  private checkShotList(): void {
    const { country, findings } = this;
    const expected = renderShotList(country);
    if (expected === undefined) return;
    const path = join(this.root, country.dir, SHOT_LIST);
    const actual = existsSync(path) ? readFileSync(path, "utf8") : undefined;
    if (actual !== expected) {
      findings.error(
        `${SHOT_LIST} ${actual === undefined ? "is missing" : "no longer matches the instructions"}: run \`pnpm content:shotlist\``,
        { file: `${country.dir}/${SHOT_LIST}` },
      );
    }
  }

  private *allFiles(): Generator<YamlFile> {
    const { country } = this;
    const loaded: (Loaded<unknown> | undefined)[] = [
      country.country,
      country.glossary,
      ...country.glossaryStrings.values(),
      ...country.events.values(),
      ...country.eventStrings.values(),
      ...country.rules,
      ...country.ruleTests,
      ...[...country.ruleStrings.values()].flatMap((strings) => [...strings.values()]),
      ...country.tasks.flatMap((task) => [task.task, task.instruction, ...task.strings.values()]),
    ];
    for (const entry of loaded) if (entry) yield entry.file;
  }
}

/**
 * Whether `after` holds a phone's last group: the match's separator and three
 * digits, with no digit and no further group of three or more after it the
 * same way (+351 217 207 000 5 dias is a phone; +351 217 207 000 123 is not).
 */
function lastPhoneGroup(after: string, separator: string): boolean {
  const group = (text: string) =>
    text.startsWith(separator) && /^\d{3}/.test(text.slice(separator.length));
  if (!group(after)) return false;
  const rest = after.slice(separator.length + 3);
  return !/^\d/.test(rest) && !group(rest);
}

/** Whether a 9-digit number carries a valid NIF check digit (mod 11). */
export function isNif(digits: string): boolean {
  const sum = [...digits.slice(0, 8)].reduce((total, d, i) => total + Number(d) * (9 - i), 0);
  const rest = sum % 11;
  return (rest < 2 ? 0 : 11 - rest) === Number(digits[8]);
}

/** Whether an 11-digit number carries a valid NISS check digit. */
export function isNiss(digits: string): boolean {
  const weights = [29, 23, 19, 17, 13, 11, 7, 5, 3, 2];
  const sum = weights.reduce((total, w, i) => total + Number(digits[i]) * w, 0);
  return 9 - (sum % 10) === Number(digits[10]);
}

/** Field names read through `{"var": "event.<field>"}` anywhere in a JsonLogic expression. */
export function eventVariables(logic: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node)) {
        const name = key === "var" ? (Array.isArray(value) ? value[0] : value) : undefined;
        if (typeof name === "string" && name.startsWith("event.")) {
          found.push(name.slice("event.".length).split(".")[0] ?? "");
        }
        walk(value);
      }
    }
  };
  walk(logic);
  return found;
}

interface Mismatch {
  /** Path inside the fixture case. */
  path: DataPath;
  message: string;
}

/** What a fixture case lists that the replay did not give; each listed item compared exactly. */
function compareCase(
  testCase: RuleTestCase,
  result: ReplayResult,
  ruleId: string | undefined,
): Mismatch[] {
  const mismatches: Mismatch[] = [];
  const { expect } = testCase;
  const differ = (path: DataPath, expected: unknown, actual: unknown) => {
    for (const leaf of differences(expected, actual, [])) {
      const where = formatPath([...path, ...leaf.path].slice(1));
      mismatches.push({
        path: [...path, ...leaf.path],
        message: `${where}: expected ${show(leaf.expected)}, got ${show(leaf.actual)}`,
      });
    }
  };

  for (const [name, expected] of Object.entries(expect.ledgers ?? {})) {
    differ(["expect", "ledgers", name], expected, result.ledgers[name] ?? {});
  }
  for (const [task, expected] of Object.entries(expect.tasks ?? {})) {
    const actual = result.tasks.filter((instance) => instance.task === task);
    const path = ["expect", "tasks", task];
    if (actual.length !== expected.length) {
      const keys = (list: { key?: unknown }[]) =>
        list.length === 0 ? "none" : list.map((item) => String(item.key ?? "?")).join(", ");
      mismatches.push({
        path,
        message: `tasks.${task}: expected ${expected.length} instance(s) (${keys(expected)}), got ${actual.length} (${keys(actual)})`,
      });
      continue;
    }
    expected.forEach((item, index) => {
      const instance =
        item["key"] === undefined
          ? actual[index]
          : actual.find((candidate) => candidate.key === item["key"]);
      if (!instance) {
        mismatches.push({
          path: [...path, index],
          message: `tasks.${task}[${index}]: no instance with key ${show(item["key"])}`,
        });
        return;
      }
      for (const [field, value] of Object.entries(item)) {
        differ(
          [...path, index, field],
          value,
          (instance as unknown as Record<string, unknown>)[field],
        );
      }
    });
  }
  if (expect.alerts) {
    const actual = result.alerts.filter((alert) => alert.rule === ruleId).map((a) => a.alert);
    differ(["expect", "alerts"], [...expect.alerts].sort(), [...actual].sort());
  }
  const codes = result.notices.map((notice) => notice.code);
  if (expect.notices) {
    differ(["expect", "notices"], expect.notices, codes);
  } else {
    // A case that does not expect notices must not hide an expression that failed.
    for (const notice of result.notices) {
      if (notice.code !== "evaluation_error") continue;
      mismatches.push({ path: [], message: `the replay could not evaluate: ${notice.message}` });
    }
  }
  return mismatches;
}

interface Difference {
  path: (string | number)[];
  expected: unknown;
  actual: unknown;
}

/** Leaf-by-leaf differences; objects and arrays must match exactly, key for key. */
function differences(expected: unknown, actual: unknown, path: (string | number)[]): Difference[] {
  const isObject = (value: unknown): value is Record<string, unknown> =>
    value !== null && typeof value === "object" && !Array.isArray(value);
  if (isObject(expected) && isObject(actual)) {
    const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])];
    return keys.flatMap((key) => differences(expected[key], actual[key], [...path, key]));
  }
  if (Array.isArray(expected) && Array.isArray(actual) && expected.length === actual.length) {
    return expected.flatMap((item, index) => differences(item, actual[index], [...path, index]));
  }
  return JSON.stringify(expected) === JSON.stringify(actual) ? [] : [{ path, expected, actual }];
}

function show(value: unknown): string {
  return value === undefined ? "nothing" : JSON.stringify(value);
}
