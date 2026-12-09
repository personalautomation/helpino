import { describe, expect, it } from "vitest";
import { checkLogic, type CheckScope } from "./check.ts";
import { evaluate, LogicError, roundTo, type Env } from "./logic.ts";

const HOLIDAYS_2026 = ["2026-01-01", "2026-04-03", "2026-04-05", "2026-04-25", "2026-05-01"];
const env: Env = {
  today: "2026-05-15",
  ledgers: { iva_turnover_pt: { "2026": 12000 }, ss_income: { "2026-Q2": 300, "2026-05": 7 } },
  holidays: (year) => (year === 2026 ? HOLIDAYS_2026 : undefined),
};
const ev = (expression: unknown, data: unknown = {}, extra: Env = {}) =>
  evaluate(expression, data, { ...env, ...extra });

describe("JsonLogic operations", () => {
  it("var reads dot paths, falls back to its default and returns null when missing", () => {
    const data = { profile: { a: { b: 2 }, zero: 0 } };
    expect(ev({ var: "profile.a.b" }, data)).toBe(2);
    expect(ev({ var: ["profile.zero", 5] }, data)).toBe(0);
    expect(ev({ var: ["profile.none", 5] }, data)).toBe(5);
    expect(ev({ var: "profile.none.deeper" }, data)).toBeNull();
    expect(ev({ var: "" }, data)).toBe(data);
  });

  it("var refuses prototype keys", () => {
    expect(() => ev({ var: "profile.__proto__" }, { profile: {} })).toThrow(LogicError);
    expect(() => ev({ var: "constructor.name" }, {})).toThrow(LogicError);
  });

  it("compares the JsonLogic way: == coerces, === does not", () => {
    expect(ev({ "==": [1, "1"] })).toBe(true);
    expect(ev({ "===": [1, "1"] })).toBe(false);
    expect(ev({ "!=": [1, "2"] })).toBe(true);
    expect(ev({ "!==": [1, 1] })).toBe(false);
    expect(ev({ "<": [1, 2] })).toBe(true);
    expect(ev({ "<": [1, 2, 2] })).toBe(false);
    expect(ev({ "<=": [1, 2, 2] })).toBe(true);
    expect(ev({ ">": ["2026-05-01", "2026-04-30"] })).toBe(true);
    expect(ev({ ">=": [3, 3] })).toBe(true);
  });

  it("logic: and/or return a value and short-circuit, ! treats an empty array as false", () => {
    expect(ev({ and: [true, 0, { var: "x.__proto__" }] })).toBe(0);
    expect(ev({ or: [0, "", "yes"] })).toBe("yes");
    expect(ev({ "!": [[]] })).toBe(true);
    expect(ev({ "!!": ["0"] })).toBe(true);
    expect(ev({ if: [false, 1, true, 2, 3] })).toBe(2);
    expect(ev({ if: [false, 1, 3] })).toBe(3);
    expect(ev({ if: [false, 1] })).toBeNull();
  });

  it("arithmetic, min, max, cat and in", () => {
    expect(ev({ "+": [1, "2", 3] })).toBe(6);
    expect(ev({ "*": [1000, 0.7] })).toBe(700);
    expect(ev({ "-": [5] })).toBe(-5);
    expect(ev({ "-": [5, 2] })).toBe(3);
    expect(ev({ "/": [9, 3] })).toBe(3);
    expect(ev({ "%": [7, 3] })).toBe(1);
    expect(ev({ max: [20, 15.5] })).toBe(20);
    expect(ev({ min: [20, 15.5] })).toBe(15.5);
    expect(ev({ cat: ["2026", "-Q", 1] })).toBe("2026-Q1");
    expect(ev({ in: ["b", ["a", "b"]] })).toBe(true);
    expect(ev({ in: ["Q1", "2026-Q1"] })).toBe(true);
  });

  it("refuses an unknown operation and a wrong number of arguments", () => {
    expect(() => ev({ eval: ["1"] })).toThrow('unknown operation "eval"');
    expect(() => ev({ "/": [1] })).toThrow("/ takes 2 arguments, got 1");
    expect(() => ev({ and: [] })).toThrow("and takes at least 1 argument, got 0");
    expect(() => ev({ a: 1, b: 2 })).toThrow("exactly one operation");
  });
});

describe("Helpino operations", () => {
  it("period keys", () => {
    expect(ev({ quarter: ["2026-02-03"] })).toBe("2026-Q1");
    expect(ev({ quarter: ["2026-10-01"] })).toBe("2026-Q4");
    expect(ev({ year: "2026-12-31" })).toBe("2026");
    expect(ev({ month: ["2026-03-09"] })).toBe("2026-03");
    expect(ev({ quarter: [null] })).toBeNull();
    expect(() => ev({ quarter: ["2026-02-30"] })).toThrow("not an ISO date");
  });

  it("months_since counts whole months, to today or to a given date", () => {
    expect(ev({ months_since: ["2025-05-15"] })).toBe(12);
    expect(ev({ months_since: ["2025-05-16"] })).toBe(11);
    expect(ev({ months_since: ["2025-01-10", "2026-02-01"] })).toBe(12);
    expect(ev({ months_since: ["2025-01-10", "2026-01-01"] })).toBe(11);
    expect(ev({ months_since: ["2026-06-01", "2026-03-01"] })).toBe(-3);
    expect(ev({ months_since: [null] })).toBeNull();
  });

  it("add_months clamps to the end of the month, over leap years and backwards", () => {
    expect(ev({ add_months: ["2026-01-31", 1] })).toBe("2026-02-28");
    expect(ev({ add_months: ["2028-01-31", 1] })).toBe("2028-02-29");
    expect(ev({ add_months: ["2026-02-01", -4] })).toBe("2025-10-01");
    expect(ev({ add_months: ["2026-12-15", 1] })).toBe("2027-01-15");
  });

  it("ledger reads totals, resolves current periods against today, and gives 0 for nothing", () => {
    expect(ev({ ledger: ["iva_turnover_pt", "current_year"] })).toBe(12000);
    expect(ev({ ledger: ["ss_income", "current_quarter"] })).toBe(300);
    expect(ev({ ledger: ["ss_income", "current_month"] })).toBe(7);
    expect(ev({ ledger: ["ss_income", "2026-Q1"] })).toBe(0);
    expect(ev({ ledger: ["nothing", "2026"] })).toBe(0);
  });

  it("last_day_of_month_after_quarter reads the period being scheduled", () => {
    const at = (end: string) =>
      ev({ last_day_of_month_after_quarter: [] }, {}, { period: { key: "", start: "", end } });
    expect(at("2026-03-31")).toBe("2026-04-30");
    expect(at("2026-06-30")).toBe("2026-07-31");
    expect(at("2026-12-31")).toBe("2027-01-31");
    expect(() => ev({ last_day_of_month_after_quarter: [] })).toThrow("no period");
  });

  it("add_business_days skips weekends and public holidays", () => {
    // Wednesday 1 April 2026: Good Friday (3rd) and the weekend are skipped.
    expect(ev({ add_business_days: ["2026-04-01", 5] })).toBe("2026-04-09");
    // Friday 24 April: Saturday 25 April is a holiday on a weekend anyway.
    expect(ev({ add_business_days: ["2026-04-24", 1] })).toBe("2026-04-27");
    // Thursday 30 April: 1 May is a holiday.
    expect(ev({ add_business_days: ["2026-04-30", 1] })).toBe("2026-05-04");
    expect(ev({ add_business_days: ["2026-04-09", -5] })).toBe("2026-04-01");
    expect(() => ev({ add_business_days: ["2026-12-30", 5] })).toThrow(
      "no public holidays recorded for 2027",
    );
  });

  it("round rounds money half away from zero without binary drift", () => {
    expect(ev({ round: [49.933333, 2] })).toBe(49.93);
    expect(ev({ round: [1.005, 2] })).toBe(1.01);
    expect(ev({ round: [2.5] })).toBe(3);
    expect(roundTo(-2.5)).toBe(-3);
    expect(roundTo(0.1 + 0.2, 2)).toBe(0.3);
    expect(ev({ round: [1234, -2] })).toBe(1200);
    expect(ev({ round: [-1250, -2] })).toBe(-1300);
    expect(roundTo(1e21, 2)).toBe(1e21);
    expect(roundTo(1e-7, 2)).toBe(0);
    expect(roundTo(-0.07 + 0.1 * 0.7, 2)).toBe(0);
    expect(roundTo(1.5e-7, 7)).toBe(2e-7);
    expect(roundTo(1.005e-7, 9)).toBe(1.01e-7);
    expect(roundTo(1.5, 400)).toBe(1.5);
    expect(roundTo(12345.678, 305)).toBe(12345.678);
    expect(roundTo(1e-7, 400)).toBe(1e-7);
    expect(roundTo(Number.NaN, 2)).toBeNaN();
  });

  it("round refuses a value that is not a number instead of turning it into 0", () => {
    expect(() => ev({ round: [{ "/": [1, 0] }, 2] })).toThrow(LogicError);
    expect(() => ev({ round: ["abc"] })).toThrow(LogicError);
    expect(() => ev({ round: [1.5, 0.5] })).toThrow(LogicError);
  });
});

describe("checkLogic", () => {
  const scope: CheckScope = {
    roots: new Set(["profile", "params"]),
    params: new Set(["threshold_eur"]),
    ledgers: new Set(["iva_turnover_pt"]),
  };

  it("passes a sound expression", () => {
    const expression = {
      ">=": [{ ledger: ["iva_turnover_pt", "current_year"] }, { var: "params.threshold_eur" }],
    };
    expect(checkLogic(expression, scope)).toEqual([]);
  });

  it("names an unknown operation and a wrong number of arguments, with their path", () => {
    expect(checkLogic({ and: [{ evil: [1] }, { "/": [1] }] }, scope)).toEqual([
      { path: ["and", 0, "evil"], message: 'unknown operation "evil"' },
      { path: ["and", 1, "/"], message: "/ takes 2 arguments, got 1" },
    ]);
  });

  it("names a param the rule does not declare and data not available here", () => {
    expect(
      checkLogic({ "+": [{ var: "params.rate" }, { var: "event.amount" }, { var: "x" }] }, scope),
    ).toEqual([
      { path: ["+", 0, "var"], message: 'var "params.rate": the rule declares no param "rate"' },
      {
        path: ["+", 1, "var"],
        message: expect.stringContaining('var "event.amount": event.* is available only where'),
      },
      {
        path: ["+", 2, "var"],
        message: expect.stringContaining('"x" is not data a rule can read'),
      },
    ]);
  });

  it("names unknown or computed ledgers, computed paths and period-only operations", () => {
    expect(
      checkLogic(
        [
          { ledger: ["nope", "current_year"] },
          { ledger: [{ cat: ["a"] }, "2026"] },
          { var: { cat: ["profile.", "a"] } },
          { last_day_of_month_after_quarter: [] },
        ],
        scope,
      ).map((problem) => problem.message),
    ).toEqual([
      'ledger "nope" is written by no rule of this country',
      "ledger: the ledger name must be written out as text, not computed",
      "var: the path must be written out as text, not computed",
      "last_day_of_month_after_quarter works only in schedules, where there is a period",
    ]);
  });

  it("names a period field that does not exist (a period has only key, start and end)", () => {
    const inSchedule: CheckScope = { ...scope, roots: new Set(["profile", "params", "period"]) };
    const read = (path: string) => checkLogic({ var: path }, inSchedule);
    expect(read("period.key")).toEqual([]);
    expect(read("period.start")).toEqual([]);
    expect(read("period.end")).toEqual([]);
    expect(read("period.quarter")).toEqual([
      { path: ["var"], message: 'var "period.quarter": a period has only key, start and end' },
    ]);
  });
});
