import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCountryBundle, stableJson } from "./bundle.ts";
import { checkContent } from "./check.ts";
import { main } from "./cli.ts";
import { renderShotList, writePlaceholders, writeShotLists } from "./shotlist.ts";
import { fixtureCopy, FIXTURE_ROOT, TASK } from "./test-helpers.ts";

const fixtureCountry = (root = FIXTURE_ROOT) => {
  const country = checkContent(root).content.countries[0];
  if (!country) throw new Error("fixture country missing");
  return country;
};

describe("the bundle", () => {
  it("renders the fixture content as deterministic JSON", async () => {
    const json = stableJson(buildCountryBundle(fixtureCountry()));
    expect(json).toBe(stableJson(buildCountryBundle(fixtureCountry())));
    await expect(json).toMatchFileSnapshot(join(FIXTURE_ROOT, "expected-bundle.json"));
  });

  it("carries per-locale stale and missing keys for the app's fallback", () => {
    const bundle = buildCountryBundle(fixtureCountry()) as {
      tasks: Record<
        string,
        { translation: Record<string, unknown>; strings: Record<string, object> }
      >;
    };
    const task = bundle.tasks["zz.sample-task"];
    expect(task?.translation["ru"]).toMatchObject({
      status: "machine",
      stale: ["steps.open-portal.title"],
      missing: ["steps.done.title"],
    });
    expect(Object.keys(task?.strings["ru"] ?? {})).not.toContain("_hashes");
  });

  it("carries the same translation state for alert texts, by tax year and locale", () => {
    const root = fixtureCopy();
    const rule = join(root, "content/zz/rules/2026/ss-independent.yaml");
    writeFileSync(
      rule,
      `${readFileSync(rule, "utf8")}\nalerts:\n  - id: big\n    when: { ">": [{ "ledger": ["ss_income_services", "current_quarter"] }, 5000] }\n`,
    );
    const strings = join(root, "content/zz/rules/2026/strings");
    mkdirSync(strings);
    writeFileSync(
      join(strings, "en.yaml"),
      "zz:\n  ss-independent:\n    alerts:\n      big:\n        title: A big quarter\n        body: Check it.\n",
    );
    writeFileSync(
      join(strings, "ru.yaml"),
      "_meta:\n  source: en\n  status: machine\n  reviewed_by: []\nzz:\n  ss-independent:\n    alerts:\n      big:\n        title: Большой квартал\n",
    );
    const bundle = buildCountryBundle(fixtureCountry(root)) as {
      rule_translation: Record<string, Record<string, unknown>>;
    };
    expect(bundle.rule_translation["2026"]).toEqual({
      ru: {
        status: "machine",
        reviewed_by: [],
        stale: ["zz.ss-independent.alerts.big.title"],
        missing: ["zz.ss-independent.alerts.big.body"],
      },
    });
  });

  it("content:build writes one JSON file per country", () => {
    const root = fixtureCopy();
    const lines: string[] = [];
    expect(main(["build"], root, (line) => lines.push(line))).toBe(0);
    expect(lines).toContain("wrote build/content/zz.json");
  });

  it("content:build refuses broken content", () => {
    const root = fixtureCopy();
    const file = join(root, TASK, "instruction.yaml");
    writeFileSync(file, readFileSync(file, "utf8").replace("kind: navigate", "kind: jump"));
    const lines: string[] = [];
    expect(main(["build"], root, (line) => lines.push(line))).toBe(1);
    expect(lines.join("\n")).toContain("content:build refused");
  });
});

describe("the shot list", () => {
  it("is committed as generated", () => {
    for (const root of [FIXTURE_ROOT]) {
      for (const country of checkContent(root).content.countries) {
        expect(readFileSync(join(root, country.dir, "shot-list.md"), "utf8")).toBe(
          renderShotList(country),
        );
      }
    }
  });

  it("lists every shot with its number, step, page, capture, mask and file name (AC9)", () => {
    const text = renderShotList(fixtureCountry()) ?? "";
    expect(text).toContain("- [ ] **S01** · step `open-portal`: Open the portal");
    expect(text).toContain("  - Portal page: Home page (https://gov.example.org/)");
    expect(text).toContain("  - Capture: The home page with the login button.");
    expect(text).toContain("  - Mask: Nothing.");
    expect(text).toContain("  - Save as: `content/zz/tasks/sample-task/media/open-portal.png`");
    expect(text).toContain("`999999990`");
  });

  it("changes nothing when generated again", () => {
    const root = fixtureCopy();
    const path = join(root, "content/zz/shot-list.md");
    const before = readFileSync(path, "utf8");
    writeShotLists(checkContent(root).content);
    writeShotLists(checkContent(root).content);
    expect(readFileSync(path, "utf8")).toBe(before);
  });
});

describe("placeholder cards", () => {
  it("never overwrite an existing file", () => {
    const root = fixtureCopy();
    const path = join(root, TASK, "media/open-portal.svg");
    writeFileSync(path, "a real image");
    expect(writePlaceholders(checkContent(root).content)).toEqual([]);
    expect(readFileSync(path, "utf8")).toBe("a real image");
  });

  it('show "Screenshot pending", the shot number and what to capture (AC8)', () => {
    const svg = readFileSync(join(FIXTURE_ROOT, TASK, "media/open-portal.svg"), "utf8");
    expect(svg).toContain("SCREENSHOT PENDING · S01");
    expect(svg).toContain("The home page with the login button.");
    expect(svg).toContain("zz.sample-task / open-portal");
  });
});
