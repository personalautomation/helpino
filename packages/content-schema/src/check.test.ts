import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkContent, MAX_MEDIA_BYTES } from "./check.ts";
import { formatFinding } from "./findings.ts";
import { checkWith, fixtureCopy, FIXTURE_ROOT, TASK } from "./test-helpers.ts";

const errorsOf = (result: ReturnType<typeof checkContent>) =>
  result.findings.errors.map(formatFinding);
const warningsOf = (result: ReturnType<typeof checkContent>) =>
  result.findings.warnings.map(formatFinding);

/** Exactly one error, containing every given part. */
function expectOneError(result: ReturnType<typeof checkContent>, ...parts: string[]) {
  const errors = errorsOf(result);
  expect(errors, errors.join("\n")).toHaveLength(1);
  for (const part of parts) expect(errors[0]).toContain(part);
}

describe("the fixture country", () => {
  it("passes", () => {
    expect(errorsOf(checkContent(FIXTURE_ROOT))).toEqual([]);
  });

  it("reports stale and missing translation keys one by one, and still passes (AC5)", () => {
    const result = checkContent(FIXTURE_ROOT);
    const warnings = warningsOf(result);
    expect(warnings).toContainEqual(
      expect.stringMatching(/ru\.yaml:\d+: ru: steps\.open-portal\.title is stale/),
    );
    expect(warnings).toContainEqual(expect.stringContaining("ru: steps.done.title is missing"));
    expect(warnings.filter((warning) => warning.includes("ru:"))).toHaveLength(2);
    expect(result.findings.errors).toEqual([]);
  });

  it("reports a translated key whose English text changed as stale", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "label: Done it",
      to: "label: I did it",
    });
    expect(errorsOf(result)).toEqual([]);
    expect(warningsOf(result)).toContainEqual(
      expect.stringContaining("ru: actions.issued.label is stale"),
    );
  });
});

describe("schema errors name the file, the line and what is wrong (AC2)", () => {
  it("an unknown step kind", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: "kind: navigate",
      to: "kind: jump",
    });
    expectOneError(
      result,
      `${TASK}/instruction.yaml:9:`,
      "steps[0].kind",
      "must be one of",
      '"jump"',
    );
  });

  it("an unknown property", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: "version: 1",
      to: "version: 1\ncolour: red",
    });
    expectOneError(result, `${TASK}/task.yaml:4:`, 'unknown property "colour"');
  });

  it("a missing required property", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: "      mask: Nothing.\n",
      to: "",
    });
    expectOneError(result, `${TASK}/instruction.yaml:`, 'missing required property "mask"');
  });

  it("broken YAML", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: "version: 1",
      to: "version: 1\nversion: 2",
    });
    expectOneError(result, `${TASK}/task.yaml:4:`, "YAML");
  });

  it("a branch with two targets", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: "goto_step: done",
      to: "goto_step: done\n        goto_task: zz.sample-task",
    });
    expectOneError(result, "goto_step and goto_task cannot be used together");
  });

  it("an enum event field without values", () => {
    const result = checkWith({
      file: "content/zz/events/payment_received.yaml",
      from: "has_invoice: { type: boolean,",
      to: "has_invoice: { type: enum,",
    });
    expectOneError(result, "payment_received.yaml:5:", 'missing required property "values"');
  });

  it("a file that is not part of the format", () => {
    const root = fixtureCopy();
    writeFileSync(join(root, "content/zz/notes.yaml"), "a: 1\n");
    expectOneError(checkContent(root), "content/zz/notes.yaml", "not a known content file");
  });
});

describe("missing English text names the task and the step (AC3)", () => {
  it("a step without a title", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "    title: Open the portal\n",
      to: "",
    });
    expectOneError(result, "task zz.sample-task", 'step "open-portal" has no English title');
  });

  it("a checkpoint without its text", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "    checkpoint: You see the home page.\n",
      to: "",
    });
    expectOneError(
      result,
      'step "open-portal" has checkpoint: true but no English checkpoint text',
    );
  });

  it("a branch that goes nowhere without an explanation", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "        body: Ask for a new one.\n",
      to: "",
    });
    expectOneError(result, 'branch "forgot-password" goes nowhere');
  });

  it("an English key nothing uses", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "  done:\n",
      to: "  gone:\n    title: Old\n  done:\n",
    });
    expectOneError(result, "en.yaml:", "unknown key steps.gone.title");
  });

  it("an ICU argument the step does not define", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "title: All done",
      to: "title: All done, {name}",
    });
    expectOneError(
      result,
      '{name} in steps.done.variants.short.title is not defined for step "done"',
    );
  });
});

describe("references must resolve (AC4)", () => {
  const instruction = `${TASK}/instruction.yaml`;

  it("a step citing an undeclared source", () => {
    const result = checkWith({
      file: instruction,
      from: "sources: [gov-help]",
      to: "sources: [nope]",
    });
    expectOneError(result, `${instruction}:`, 'step "open-portal" cites source "nope"');
  });

  it("a rule param citing an undeclared source", () => {
    const result = checkWith({
      file: "content/zz/rules/2026/ss-independent.yaml",
      from: "{ value: 0.214, source: ss-guia-independentes }",
      to: "{ value: 0.214, source: nope }",
    });
    expectOneError(
      result,
      "ss-independent.yaml:11:",
      'param "contribution_rate" cites source "nope"',
    );
  });

  it("a glossary term citing an undeclared source", () => {
    const result = checkWith({
      file: "content/zz/glossary/terms.yaml",
      from: /source: gov-portal\n {4}example/,
      to: "source: nope\n    example",
    });
    expectOneError(result, "terms.yaml:", 'glossary term "nif" cites source "nope"');
  });

  it("an unknown glossary term", () => {
    const result = checkWith({
      file: instruction,
      from: "glossary: [receipt]",
      to: "glossary: [invoice]",
    });
    expectOneError(result, 'unknown glossary term "invoice"');
  });

  it("an unknown trigger event", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: "event: payment_received",
      to: "event: paid",
    });
    expectOneError(result, 'trigger.event "paid" is not an event of zz');
  });

  it("an unknown event field in the trigger", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: '"event.has_invoice"',
      to: '"event.invoiced"',
    });
    expectOneError(result, 'event.invoiced is not a field of event "payment_received"');
  });

  it("an unknown event in a rule", () => {
    const result = checkWith({
      file: "content/zz/rules/2026/ss-independent.yaml",
      from: "- event: payment_received",
      to: "- event: paid",
    });
    expectOneError(result, 'on_event "paid" is not an event of zz');
  });

  it("an unknown task", () => {
    const result = checkWith({
      file: instruction,
      from: "goto_step: done",
      to: "goto_task: zz.other-task",
    });
    expectOneError(result, 'goes to unknown task "zz.other-task"');
  });

  it("an unknown task in a rule", () => {
    const result = checkWith({
      file: "content/zz/rules/2026/ss-independent.yaml",
      from: "task: zz.sample-task",
      to: "task: zz.other",
    });
    expectOneError(result, 'schedule refers to unknown task "zz.other"');
  });

  it("an unknown step", () => {
    const result = checkWith({
      file: instruction,
      from: "goto_step: done",
      to: "goto_step: finish",
    });
    expectOneError(result, 'goes to unknown step "finish"');
  });

  it("an unknown action or state", () => {
    expectOneError(
      checkWith({
        file: instruction,
        from: "completes_with: issued",
        to: "completes_with: finished",
      }),
      'completes with unknown action "finished"',
    );
    expectOneError(
      checkWith({ file: `${TASK}/task.yaml`, from: "sets: done", to: "sets: finished" }),
      'action "issued" sets unknown state "finished"',
    );
  });
});

describe("what the bundle would lose or ship wrongly", () => {
  it("two rule files with the same id", () => {
    const root = fixtureCopy();
    const rules = join(root, "content/zz/rules");
    mkdirSync(join(rules, "2025"));
    const text = readFileSync(join(rules, "2026/ss-independent.yaml"), "utf8");
    writeFileSync(
      join(rules, "2025/ss-independent.yaml"),
      text.replace("tax_year: 2026", "tax_year: 2025"),
    );
    expectOneError(checkContent(root), 'rule id "zz.ss-independent" is already used by');
  });

  it("a variant reading an event field that does not exist", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: '{ "var": "profile.short" }',
      to: '{ "var": "event.has_invoce" }',
    });
    expectOneError(
      result,
      "instruction.yaml:",
      'event.has_invoce is not a field of event "payment_received"',
    );
  });

  it("a variant reading a field the event has", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: '{ "var": "profile.short" }',
      to: '{ "var": "event.has_invoice" }',
    });
    expect(errorsOf(result)).toEqual([]);
  });

  it("a translation using an argument its English text does not", () => {
    const result = checkWith({
      file: `${TASK}/strings/ru.yaml`,
      from: "RU Tap {ui_label}.",
      to: "RU Tap {ui_lable}.",
    });
    expectOneError(result, "ru.yaml:", "ru: {ui_lable} in steps.");
  });

  it("a translation into a locale the country does not list", () => {
    const root = fixtureCopy();
    const strings = join(root, TASK, "strings");
    copyFileSync(join(strings, "ru.yaml"), join(strings, "uk.yaml"));
    expectOneError(checkContent(root), "uk.yaml", '"uk" is not among the locales of zz');
  });
});

describe("screenshots and examples", () => {
  it("a step that changes the screen without a screenshot", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: "kind: check",
      to: "kind: click",
    });
    expectOneError(result, 'step "done" (click) changes the screen and needs a screenshot');
  });

  it("a navigation without a checkpoint", () => {
    const result = checkWith(
      { file: `${TASK}/instruction.yaml`, from: "    checkpoint: true\n", to: "" },
      { file: `${TASK}/strings/en.yaml`, from: "    checkpoint: You see the home page.\n", to: "" },
    );
    expectOneError(result, 'step "open-portal" navigates and needs "checkpoint: true"');
  });

  it("a screenshot file that does not exist", () => {
    const root = fixtureCopy();
    rmSync(join(root, TASK, "media/open-portal.svg"));
    expectOneError(
      checkContent(root),
      "media/open-portal.svg does not exist",
      "pnpm content:shotlist --placeholders",
    );
  });

  it("a screenshot over the size limit", () => {
    const root = fixtureCopy();
    writeFileSync(join(root, TASK, "media/open-portal.svg"), "x".repeat(MAX_MEDIA_BYTES + 1));
    expectOneError(checkContent(root), "is larger than 500 KB");
  });

  it("a NIF that is not a fake example", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "Use NIF 999999990",
      to: "Use NIF 245678901",
    });
    expectOneError(result, "en.yaml:", "245678901 looks like a NIF");
  });

  it.each([
    ["at the end of a sentence", "Use NIF 245678901.", "245678901"],
    ["before a comma", "Use NIF 245678901, then", "245678901"],
    ["in groups of three", "Use NIF 245 678 901", "245678901"],
    ["as a spaced NISS", "Use NIF 123 456 789 01", "12345678901"],
  ])("a real-looking number %s", (_, to, number) => {
    const result = checkWith({ file: `${TASK}/strings/en.yaml`, from: "Use NIF 999999990", to });
    expectOneError(result, "en.yaml:", `${number} looks like a NIF`);
  });

  it("a decimal or a longer number is no NIF", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "Use NIF 999999990",
      to: "Use NIF 999999990 (0.123456789 or 1234567890123)",
    });
    expect(errorsOf(result)).toEqual([]);
  });
});

describe("the shot list", () => {
  it("must match the instructions, or the check says to regenerate it (AC10)", () => {
    const result = checkWith({
      file: `${TASK}/instruction.yaml`,
      from: "The home page with the login button.",
      to: "The home page.",
    });
    expectOneError(
      result,
      "content/zz/shot-list.md",
      "no longer matches the instructions",
      "run `pnpm content:shotlist`",
    );
  });

  it("must exist when there are screenshots", () => {
    const root = fixtureCopy();
    rmSync(join(root, "content/zz/shot-list.md"));
    expectOneError(checkContent(root), "shot-list.md is missing");
  });
});
