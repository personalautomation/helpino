import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
  it("two rule files with the same id in one tax year", () => {
    const root = fixtureCopy();
    const rules = join(root, "content/zz/rules/2026");
    copyFileSync(join(rules, "ss-independent.yaml"), join(rules, "ss-independent-copy.yaml"));
    copyFileSync(
      join(rules, "ss-independent.test.yaml"),
      join(rules, "ss-independent-copy.test.yaml"),
    );
    expectOneError(
      checkContent(root),
      'rule id "zz.ss-independent" is already used for tax year 2026 by',
    );
  });

  it("the same rule id in another tax year is that year's version", () => {
    const root = fixtureCopy();
    const rules = join(root, "content/zz/rules");
    mkdirSync(join(rules, "2025"));
    const text = readFileSync(join(rules, "2026/ss-independent.yaml"), "utf8");
    writeFileSync(
      join(rules, "2025/ss-independent.yaml"),
      text.replace("tax_year: 2026", "tax_year: 2025").replace(/schedules:[\s\S]*$/, ""),
    );
    writeFileSync(
      join(rules, "2025/ss-independent.test.yaml"),
      "- name: a 2025 payment uses the 2025 version\n  today: 2025-05-15\n  profile: { independent_activity: true }\n  events: [{ type: payment_received, date: 2025-02-03, amount: 10 }]\n  expect: { ledgers: { ss_income_services: { 2025-Q1: 10 } } }\n",
    );
    expect(errorsOf(checkContent(root))).toEqual([]);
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

  it("a variant reading the event of a task without a trigger", () => {
    const result = checkWith(
      { file: `${TASK}/task.yaml`, from: /trigger:\n(?: {2}.*\n)+/, to: "" },
      {
        file: `${TASK}/instruction.yaml`,
        from: '{ "var": "profile.short" }',
        to: '{ "var": "event.has_invoice" }',
      },
    );
    expectOneError(result, "instruction.yaml:", "event.has_invoice is read, but the task has no");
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

  it("a stale translation keeping an argument its new English text dropped is only a warning", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "body: Tap {ui_label}.",
      to: "body: Tap the button.",
    });
    expect(errorsOf(result)).toEqual([]);
    expect(warningsOf(result)).toContainEqual(
      expect.stringContaining("ru: steps.open-portal.body is stale"),
    );
  });

  it("a task translation key with no recorded hash is stale, so a wrong argument in it is only a warning", () => {
    const result = checkWith({
      file: `${TASK}/strings/ru.yaml`,
      from: / {2}steps\.open-portal\.body: \w+\n([^]*)RU Tap \{ui_label\}/,
      to: "$1RU Tap {ui_lable}",
    });
    expect(errorsOf(result)).toEqual([]);
    expect(warningsOf(result)).toContainEqual(
      expect.stringContaining("ru: steps.open-portal.body has no recorded hash in _hashes"),
    );
  });

  it("a stale glossary translation, which the app cannot fall back from, has its arguments checked", () => {
    const root = fixtureCopy();
    writeFileSync(
      join(root, "content/zz/glossary/ru.yaml"),
      "_meta: { source: en, status: machine, reviewed_by: [] }\n" +
        "_hashes: { nif: 0123456789ab, receipt: 0123456789ab }\n" +
        "nif: RU Налог {term}\nreceipt: RU Документ\n",
    );
    expectOneError(
      checkContent(root),
      "glossary/ru.yaml:",
      "ru: {term} in nif is not in its English text",
    );
  });

  it("an argument in glossary or event strings", () => {
    expectOneError(
      checkWith({ file: "content/zz/glossary/en.yaml", from: "Your tax", to: "Your {term} tax" }),
      "glossary/en.yaml:",
      "{term} in nif is not defined: only a step's texts take arguments",
    );
    expectOneError(
      checkWith({
        file: "content/zz/events/strings/en.yaml",
        from: "How much?",
        to: "How much, {n}?",
      }),
      "{n} in payment_received.fields.amount.question is not defined",
    );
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
    ["in groups of three", "Use NIF 123 456 789", "123456789"],
    ["grouped with no-break spaces", "Use NIF 123\u00A0456\u00A0789", "123456789"],
    ["grouped with full stops", "Use NIF 123.456.789", "123456789"],
    ["grouped with hyphens", "Use NIF 123-456-789", "123456789"],
    ["as a spaced NISS", "Use NISS 123 456 789 02", "12345678902"],
    ["first in a comma-joined list", "NIFs 245678901,999999990", "245678901"],
    ["second in a comma-joined list", "NIFs 999999990,245678901", "245678901"],
    ["grouped before a 2-digit number", "Use NIF 123 456 789 15 days", "123456789"],
    ["grouped before a 1-digit number", "Use NIF 123 456 789 5 times", "123456789"],
    ["grouped before a year", "Use NIF 123 456 789 2025", "123456789"],
    ["grouped after a year", "Em 2025 123 456 789", "123456789"],
    ["grouped after a step number", "Passo 2 123 456 789", "123456789"],
    ["grouped before a 3-digit number", "Use NIF 123 456 789 100 vezes", "123456789"],
    ["grouped after a 1-digit group", "Use NIF 1 123 456 789", "123456789"],
    ["first in a comma-joined grouped list", "NIFs 123 456 789,999 999 990", "123456789"],
    ["second in a comma-joined grouped list", "NIFs 999 999 990,123 456 789.", "123456789"],
    [
      "first in a grouped list before a number",
      "NIFs 123 456 789,999 999 990 2 vezes",
      "123456789",
    ],
    [
      "after a list comma and a longer spaced number",
      "Use NIF 999999990, ref 217 207 000 012,245678901",
      "245678901",
    ],
    [
      "before a list comma and a longer spaced number",
      "Use NIF 999999990, ref 245678901,217 207 000 012",
      "245678901",
    ],
    ["grouped after a code starting with 00", "Formulário 001 123 456 789", "123456789"],
    ["grouped after a word ending in 00 and digits", "Ref. A0012 123 456 789", "123456789"],
    ["grouped after a phone prefix and a 3-digit group", "Ligue +351 100 123 456 789", "123456789"],
    ["grouped after a code and a 3-digit group", "ref 2025-100 123 456 789", "123456789"],
    ["grouped after a document number 0034", "Fatura FT 2025/0034 123 456 789", "123456789"],
    ["grouped after a lot number 0034", "Lote 0034 123 456 789", "123456789"],
    ["grouped with a plus sign starting with 34", "saldo +345 678 907", "345678907"],
    ["grouped after a plus sign and a number", "saldo +100 123 456 789", "123456789"],
    ["grouped after a plus sign and one digit", "aumento +5 123 456 789", "123456789"],
    ["grouped after a plus sign and no country code", "(+12) 123 456 789", "123456789"],
    ["grouped after a plus sign starting with a 3-digit code", "saldo +421 000 678", "421000678"],
    ["after a 3-digit code and one more group", "saldo +421 000 678 9", "421000678"],
    ["after a 3-digit code and two more groups", "saldo +421 000 678 912 345", "421000678"],
    ["after a 3-digit code, a group and 4 digits", "saldo +421 000 678 912 3456", "421000678"],
    ["a phone whose 3-digit code starts a valid NIF", "Ligue +421 000 678 123", "421000678"],
    ["11 digits after a 3-digit code", "ajuste +421 000 678 91 234", "421000678"],
    ["a phone with a 3-digit code and hyphens", "call +421-000-678-123", "421000678"],
    ["grouped after a plus sign starting with 351", "saldo +351 234 500", "351234500"],
    ["starting with 351 before two more groups", "saldo +351 234 500 912 345", "351234500"],
    ["starting with 351 before a group and 4 digits", "saldo +351 234 500 912 3456", "351234500"],
    ["11 digits starting with 351", "ajuste +351 234 500 91 234", "351234500"],
  ])("a real-looking number %s", (_, to, number) => {
    const result = checkWith({ file: `${TASK}/strings/en.yaml`, from: "Use NIF 999999990", to });
    expectOneError(result, "en.yaml:", `${number} looks like a NIF`);
  });

  it("a grouped NISS gets no phone-number hint", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "Use NIF 999999990",
      to: "Use NISS 123 456 789 02",
    });
    expectOneError(result, "12345678902 looks like a NIF");
    expect(errorsOf(result)[0]).not.toContain("+351");
  });

  it.each([
    ["without a plus sign", "Use NIF 123 456 789", "+351", "group its digits otherwise"],
    ["after a plus sign", "Ligue +421 000 678 123", "group its digits otherwise", "PHONE_CODES"],
    ["after +351 and a longer run", "saldo +351 234 500 912 345", "after +351", "other than 351"],
    [
      "after +351 grouped with two separators",
      "Ligue +351 217 207\u00A0000",
      "after +351",
      "other than 351",
    ],
    ["after +351 missing a group", "saldo +351 234 500", "after +351", "other than 351"],
    ["after +351 and a 2-digit group", "saldo +351 234 500 91", "after +351", "other than 351"],
  ])("a refused grouped NIF %s gets its own phone-number hint", (_, to, hint, other) => {
    const result = checkWith({ file: `${TASK}/strings/en.yaml`, from: "Use NIF 999999990", to });
    expect(errorsOf(result)).toHaveLength(1);
    expect(errorsOf(result)[0]).toContain(hint);
    expect(errorsOf(result)[0]).not.toContain(other);
  });

  it("a grouped number without a valid check digit is no NIF (a phone number)", () => {
    const result = checkWith({
      file: `${TASK}/strings/en.yaml`,
      from: "Use NIF 999999990",
      to: "Use NIF 999999990, or call 300 502 502 or 217 206 707, or 1 234 567 890",
    });
    expect(errorsOf(result)).toEqual([]);
  });

  it.each([
    ["an invalid NISS", "Use the fake NIF 999 999 990 15 days before"],
    ["a valid NISS", "Use the fake NIF 999 999 990 03 days before"],
  ])("a grouped fake NIF followed by a separate number reading as %s is the fake NIF", (_, to) => {
    const result = checkWith({ file: `${TASK}/strings/en.yaml`, from: "Use NIF 999999990", to });
    expect(errorsOf(result)).toEqual([]);
  });

  it.each([
    ["a decimal comma before it", "Use NIF 999999990, rate 0,123456789"],
    ["a decimal comma after it", "Use NIF 999999990, pay 245678901,5 EUR"],
    ["a hyphenated longer number", "Use NIF 999999990, ref 1-123-456-789"],
    ["a hyphenated code", "Use NIF 999999990, ref PT-2025-217-206-700"],
    ["a code with a longer last group", "Use NIF 999999990, ref 217-206-700-0123"],
    ["a phone with an extension", "Use NIF 999999990, call 217 206 700-1"],
    ["an international phone number", "Use NIF 999999990, call +351 217 207 000"],
    ["a phone with 00351", "Use NIF 999999990, call 00351 217 206 700"],
    ["a phone with +351 and hyphens", "Use NIF 999999990, call +351 217-206-700"],
    ["a phone with +351 and full stops", "Use NIF 999999990, call +351 217.206.700"],
    ["a phone with +351 and a no-break space", "Use NIF 999999990, call +351\u00A0217 206 700"],
    ["a phone with (+351)", "Use NIF 999999990, call (+351) 217 206 700"],
    ["a quoted phone with +351", 'Use NIF 999999990, call "+351 217 206 700"'],
    ["a phone with tel:+351", "Use NIF 999999990, call tel:+351 217 206 700"],
    ["a phone with [+351", "Use NIF 999999990, call [+351 217 206 700]"],
    ["a quoted phone starting with 351", 'Use NIF 999999990, call "+351 217 207 000"'],
    ["a Spanish phone with +34", "Use NIF 999999990, call +34 912 345 675"],
    ["a UK phone with +44", "Use NIF 999999990, call +44 123 456 789"],
    ["a Polish phone with +48", "Use NIF 999999990, call +48 123 456 789"],
    ["a Czech phone with +420", "Use NIF 999999990, call +420 123 456 789"],
    ["a Moroccan phone with +212", "Use NIF 999999990, call +212 123 456 789"],
    ["a Georgian phone with +995", "Use NIF 999999990, call +995 123 456 789"],
    [
      "a phone in brackets whose code starts a valid NIF",
      "Use NIF 999999990, call (+421) 912 359 005",
    ],
    ["a phone with +351 before a short number", "Use NIF 999999990, call +351 217 207 000 5 dias"],
    ["a phone joined to +351 by hyphens", "Use NIF 999999990, call +351-217-207-000"],
    ["a 3-digit number after a grouped fake NIF", "Use NIF 999 999 990 101 vezes"],
    [
      "a list comma before a longer hyphenated number",
      "Use NIF 999999990, ref 245678901,217-207-000-012",
    ],
  ])("a 9-digit run in %s is no NIF", (_, to) => {
    const result = checkWith({ file: `${TASK}/strings/en.yaml`, from: "Use NIF 999999990", to });
    expect(errorsOf(result)).toEqual([]);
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

describe("rules, their expressions and their fixtures (#5)", () => {
  const RULE = "content/zz/rules/2026/ss-independent.yaml";
  const FIXTURE = "content/zz/rules/2026/ss-independent.test.yaml";

  it("replays every fixture case and counts them (AC1)", () => {
    const result = checkContent(FIXTURE_ROOT);
    expect(result.summary.fixtureCases).toBe(1);
    expect(errorsOf(result)).toEqual([]);
  });

  it("a changed number names the case, the expected and the actual value (AC2)", () => {
    const result = checkWith({
      file: RULE,
      from: 'add: { "var": "event.amount" }',
      to: 'add: { "*": [{ "var": "event.amount" }, 0.9] }',
    });
    expectOneError(
      result,
      `${FIXTURE}:8:`,
      "case \"a payment adds to its quarter's income and pre-fills the quarter's task\"",
      "ledgers.ss_income_services.2026-Q1: expected 1000, got 900",
    );
  });

  it("a fixture listing a task instance the replay does not make", () => {
    const result = checkWith({ file: FIXTURE, from: "today: 2026-05-15", to: "today: 2026-03-15" });
    expectOneError(
      result,
      `${FIXTURE}:11:`,
      "tasks.zz.sample-task: expected 3 instance(s) (p1, 2026-Q1, 2026-Q2), got 2 (2026-Q1, p1)",
    );
  });

  it("a rule without a fixture file (AC3)", () => {
    const root = fixtureCopy();
    rmSync(join(root, FIXTURE));
    expectOneError(checkContent(root), `${RULE}:1:`, "add ss-independent.test.yaml next to it");
  });

  it("a fixture file without a rule", () => {
    const root = fixtureCopy();
    copyFileSync(join(root, FIXTURE), join(root, "content/zz/rules/2026/other.test.yaml"));
    expectOneError(checkContent(root), "fixture file without a rule");
  });

  it("rule and fixture files saved as .yml are reported, not loaded", () => {
    const root = fixtureCopy();
    for (const file of [RULE, FIXTURE]) {
      renameSync(join(root, file), join(root, file.replace(/\.yaml$/, ".yml")));
    }
    const errors = errorsOf(checkContent(root));
    expect(errors, errors.join("\n")).toEqual([
      expect.stringMatching(/ss-independent\.test\.yml: rule and fixture files end in \.yaml/),
      expect.stringMatching(/ss-independent\.yml: rule and fixture files end in \.yaml/),
    ]);
  });

  it("a schedule with both a window and a due expression", () => {
    const result = checkWith({
      file: RULE,
      from: "every: quarter\n",
      to: "every: quarter\n    window: { from_day: 10, to_day: 20 }\n",
    });
    expectOneError(result, `${RULE}:`, "schedules[0]: window and due cannot be used together");
  });

  it("an empty fixture file", () => {
    const result = checkWith({ file: FIXTURE, from: /^[\s\S]*$/, to: "[]\n" });
    expectOneError(result, FIXTURE, "must NOT have fewer than 1 items");
  });

  it("an operation the engine does not know, at its line (AC4)", () => {
    const result = checkWith({
      file: RULE,
      from: '{ "quarter": [{ "var": "event.date" }] }',
      to: '{ "fortnight": [{ "var": "event.date" }] }',
    });
    expectOneError(
      result,
      `${RULE}:20:`,
      'on_event[0].update[0].key: unknown operation "fortnight"',
    );
  });

  it("a param the rule does not declare, at its line (AC4)", () => {
    const result = checkWith({
      file: RULE,
      from: '{ ">": [{ "var": "event.amount" }, 0] }',
      to: '{ ">": [{ "var": "event.amount" }, { "var": "params.minimum" }] }',
    });
    expectOneError(
      result,
      `${RULE}:17:`,
      'var "params.minimum": the rule declares no param "minimum"',
    );
  });

  it("data not available where the expression sits, and a ledger no rule writes", () => {
    const result = checkWith({
      file: RULE,
      from: 'due: { "last_day_of_month_after_quarter": [] }',
      to: 'due: { "if": [{ "ledger": ["unknown", { "var": "event.date" }] }, "2026-01-01"] }',
    });
    const errors = errorsOf(result);
    expect(errors).toHaveLength(2);
    expect(errors[0]).toContain('ledger "unknown" is written by no rule of this country');
    expect(errors[1]).toContain(
      'var "event.date": event.* is available only where an event is applied',
    );
  });

  it("an expression in a task is checked too", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: 'when: { "==": [{ "var": "event.has_invoice" }, false] }',
      to: 'when: { "is": [{ "var": "event.has_invoice" }, false] }',
    });
    expectOneError(result, `${TASK}/task.yaml:9:`, 'trigger.when: unknown operation "is"');
  });

  it("a task scheduled by a rule that does not exist yet is a warning (AC10)", () => {
    const result = checkWith(
      { file: RULE, from: "task: zz.sample-task", to: "task: zz.later" },
      {
        file: FIXTURE,
        from: /zz\.sample-task:[\s\S]*$/,
        to: "zz.sample-task: [{ key: p1, due: null }]\n      zz.later: [{ key: 2026-Q1, due: 2026-04-30 }, { key: 2026-Q2, due: 2026-07-31 }]\n",
      },
    );
    expect(errorsOf(result)).toEqual([]);
    expect(warningsOf(result)).toContainEqual(
      expect.stringContaining(
        `${RULE}:23: schedule's task "zz.later" does not resolve to a task yet`,
      ),
    );
  });

  it("an alert needs an English title and body; its task may not exist yet (AC10)", () => {
    const alert =
      '\nalerts:\n  - id: big-quarter\n    when: { ">": [{ "ledger": ["ss_income_services", "current_quarter"] }, 5000] }\n    creates_task: zz.review\n';
    const without = checkWith({ file: RULE, from: /$/, to: alert });
    expect(errorsOf(without)).toEqual([
      expect.stringContaining("missing content/zz/rules/2026/strings/en.yaml"),
    ]);
    expect(warningsOf(without)).toContainEqual(
      expect.stringContaining(
        'alert "big-quarter" creates task "zz.review", which does not resolve to a task yet',
      ),
    );

    const root = fixtureCopy();
    const rule = join(root, RULE);
    writeFileSync(rule, readFileSync(rule, "utf8") + alert);
    mkdirSync(join(root, "content/zz/rules/2026/strings"));
    writeFileSync(
      join(root, "content/zz/rules/2026/strings/en.yaml"),
      "zz:\n  ss-independent:\n    alerts:\n      big-quarter:\n        title: A big quarter\n",
    );
    expectOneError(
      checkContent(root),
      'alert "big-quarter" of zz.ss-independent has no English body',
    );
  });

  it("a fixture whose replay cannot evaluate an expression fails, naming why", () => {
    const result = checkWith({
      file: RULE,
      from: 'due: { "last_day_of_month_after_quarter": [] }',
      to: 'due: { "add_business_days": [{ "var": "period.end" }, 1] }',
    });
    expect(errorsOf(result)).toContainEqual(
      expect.stringContaining(
        "the replay could not evaluate: zz.ss-independent zz.sample-task 2026-Q1 due: add_business_days: no public holidays recorded for 2026",
      ),
    );
  });

  it("a deadline rule must have a due expression", () => {
    const result = checkWith({
      file: `${TASK}/task.yaml`,
      from: "rule: zz.sample-task.due",
      to: "rule: zz.ss-independent",
    });
    expectOneError(result, 'due.rule "zz.ss-independent" is not a deadline rule in 2026');
  });

  it("every tax year's version of a deadline rule must have a due expression", () => {
    const root = fixtureCopy();
    const rule = readFileSync(join(root, RULE), "utf8");
    mkdirSync(join(root, "content/zz/rules/2027"));
    writeFileSync(
      join(root, "content/zz/rules/2027/ss-independent.yaml"),
      rule.replace("tax_year: 2026", "tax_year: 2027"),
    );
    writeFileSync(join(root, RULE), `${rule}due: { "var": "event.date" }\n`);
    const task = join(root, TASK, "task.yaml");
    writeFileSync(
      task,
      readFileSync(task, "utf8").replace("rule: zz.sample-task.due", "rule: zz.ss-independent"),
    );
    expect(errorsOf(checkContent(root))).toContainEqual(
      expect.stringContaining(
        'due.rule "zz.ss-independent" is not a deadline rule in 2027: content/zz/rules/2027/ss-independent.yaml has no due expression',
      ),
    );
  });

  it("a tax year with rules but no version of a task's deadline rule is a warning", () => {
    const root = fixtureCopy();
    const rule = readFileSync(join(root, RULE), "utf8");
    mkdirSync(join(root, "content/zz/rules/2027"));
    writeFileSync(
      join(root, "content/zz/rules/2027/other.yaml"),
      rule.replace("tax_year: 2026", "tax_year: 2027").replace("zz.ss-independent", "zz.other"),
    );
    writeFileSync(
      join(root, "content/zz/rules/2026/sample-task-due.yaml"),
      'id: zz.sample-task.due\ncountry: zz\ntax_year: 2026\ndue: { "var": "event.date" }\n',
    );
    const result = checkContent(root);
    expect(warningsOf(result)).toContainEqual(
      expect.stringContaining(
        `${TASK}/task.yaml:11: due.rule "zz.sample-task.due" has no version for 2027: zz.sample-task's instances of 2027 get no due date until it does`,
      ),
    );
    expect(warningsOf(result).join("\n")).not.toContain("has no version for 2026");
  });
});
