import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCountryBundle } from "./bundle.ts";
import { checkContent } from "./check.ts";
import { formatFinding } from "./findings.ts";
import { renderShotList } from "./shotlist.ts";
import { REPO_ROOT } from "./test-helpers.ts";

// The repository's own content/, not a fixture: keeps AC1 green in CI.

const pt = () => {
  const country = checkContent(REPO_ROOT).content.countries.find((entry) => entry.id === "pt");
  if (!country) throw new Error("content/pt is missing");
  return country;
};

describe("the repository's content", () => {
  it("passes with every rule fixture replayed, warning about tasks still to write and the placeholder screenshots (AC1)", () => {
    const result = checkContent(REPO_ROOT);
    expect(result.findings.errors.map(formatFinding)).toEqual([]);
    expect(result.summary.countries).toContain("pt");
    expect(result.summary.tasks).toBeGreaterThanOrEqual(1);
    expect(result.summary.rules).toBeGreaterThanOrEqual(3);
    expect(result.summary.fixtureCases).toBeGreaterThanOrEqual(18);
    const warnings = result.findings.warnings.map(formatFinding).join("\n");
    // The deadline rule of the fatura-recibo task exists now (#5).
    expect(warnings).not.toContain("pt.fatura-recibo.due");
    // Tasks the 2026 rules schedule arrive in M7 (#16): warnings, not errors (AC10 of #5).
    for (const task of [
      "pt.ss-quarterly-declaration",
      "pt.ss-monthly-payment",
      "pt.iva-leave-exemption",
    ]) {
      expect(warnings).toMatch(new RegExp(`"${task}".* does not resolve to a task yet`));
    }
    expect(warnings).toMatch(/\d+ placeholder screenshot\(s\)/);
  });

  it("gives every glossary term an official form, a source and an English explanation (AC11)", () => {
    const country = pt();
    const terms = country.glossary?.file.data.terms ?? {};
    expect(Object.keys(terms).length).toBeGreaterThanOrEqual(15);
    const english = country.glossaryStrings.get("en")?.file.data ?? {};
    for (const [id, term] of Object.entries(terms)) {
      expect(term.official, id).toBeTruthy();
      expect(term.source, id).toBeTruthy();
      expect(english[id], id).toEqual(expect.any(String));
    }
  });

  it("builds into a bundle with the fatura-recibo task, its English texts, the glossary, the event and the alert texts (AC6)", () => {
    const bundle = buildCountryBundle(pt()) as {
      tasks: Record<
        string,
        { instruction: { steps: { id: string }[] }; strings: { en: { steps: object } } }
      >;
      glossary: { terms: object; explanations: { en: object } };
      events: Record<string, unknown>;
      rule_strings: Record<string, Record<string, { pt: Record<string, { alerts: object }> }>>;
    };
    const task = bundle.tasks["pt.fatura-recibo"];
    expect(task?.instruction.steps.map((step) => step.id)).toContain("open-portal");
    expect(Object.keys(task?.strings.en.steps ?? {})).toContain("download-pdf");
    expect(Object.keys(bundle.glossary.terms)).toContain("fatura-recibo");
    expect(Object.keys(bundle.glossary.explanations.en)).toContain("fatura-recibo");
    expect(bundle.events).toHaveProperty("payment_received");
    expect(bundle.rule_strings["2026"]?.["en"]?.pt["iva-art53"]?.alerts).toHaveProperty(
      "threshold-passed",
      { title: expect.any(String), body: expect.any(String) },
    );
  });

  it("has an unverified English fatura-recibo draft with Portuguese labels and checkpoints (AC7)", () => {
    const task = pt().tasks.find((entry) => entry.folder === "fatura-recibo");
    expect(task?.task?.file.data.status).toBe("unverified");
    const steps = task?.instruction?.file.data.steps ?? [];
    expect(steps[0]).toMatchObject({
      id: "open-portal",
      url: "https://www.portaldasfinancas.gov.pt/",
    });
    expect(steps.map((step) => step.kind)).toContain("download");
    const english = (task?.strings.get("en")?.file.data["steps"] ?? {}) as Record<
      string,
      Record<string, unknown>
    >;
    for (const step of steps) {
      if (step.ui_label_pt)
        expect(english[step.id]?.["ui_label"], step.id).toEqual(expect.any(String));
      if (step.kind === "navigate" || step.kind === "click") {
        expect(english[step.id]?.["checkpoint"], step.id).toEqual(expect.any(String));
      }
    }
  });

  it("gives every step that changes the screen its own placeholder card (AC8)", () => {
    const task = pt().tasks.find((entry) => entry.folder === "fatura-recibo");
    const files = new Set<string>();
    for (const step of task?.instruction?.file.data.steps ?? []) {
      if (!["navigate", "click", "choose", "fill", "download"].includes(step.kind)) continue;
      const shot = step.screenshot;
      expect(shot?.status, step.id).toBe("placeholder");
      if (!shot || !task) continue;
      files.add(shot.file);
      const svg = readFileSync(join(REPO_ROOT, task.dir, shot.file), "utf8");
      expect(svg).toContain(`SCREENSHOT PENDING · ${shot.shot.split("/")[1]}`);
      expect(svg).toContain(
        shot.capture.split(" ").slice(0, 4).join(" ").replaceAll('"', "&quot;"),
      );
    }
    expect(files.size).toBeGreaterThanOrEqual(15);
  });

  it("has its shot list committed as generated (AC9)", () => {
    expect(readFileSync(join(REPO_ROOT, "content/pt/shot-list.md"), "utf8")).toBe(
      renderShotList(pt()),
    );
  });
});
