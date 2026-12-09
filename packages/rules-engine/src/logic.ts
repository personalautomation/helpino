// An interpreter for the JsonLogic subset the content uses (jsonlogic.com
// semantics), plus Helpino's own operations (docs/rules-format.md §4). Every
// operation lives in OPERATIONS: nothing outside it can run.

import {
  addDays,
  addMonths,
  formatDate,
  lastDayOfMonth,
  monthKey,
  monthsBetween,
  parseDate,
  quarterKey,
  weekday,
  yearKey,
  type Ymd,
} from "./dates.ts";
import type { JsonLogic } from "./types.ts";

/** Running totals: ledger name → period key → amount. */
export type Ledgers = Record<string, Record<string, number>>;

/** The period a schedule is making an instance for. */
export interface PeriodInfo {
  key: string;
  start: string;
  end: string;
}

/** What custom operations read besides the data: never the clock or storage. */
export interface Env {
  today?: string;
  ledgers?: Ledgers;
  /** The country's public holidays of a year; undefined when none are recorded for it. */
  holidays?: (year: number) => readonly string[] | undefined;
  period?: PeriodInfo;
}

/** An expression that cannot be evaluated: a wrong operation, argument or missing input. */
export class LogicError extends Error {}

interface Context {
  data: unknown;
  env: Env;
  evaluate: (node: JsonLogic) => unknown;
}

export interface Operation {
  min: number;
  /** Undefined: any number of arguments. */
  max?: number;
  /** Receives its arguments unevaluated (short-circuiting operations). */
  lazy?: boolean;
  /** The part of Env it reads; the checker refuses it where that is not available. */
  needs?: "period";
  run: (args: unknown[], context: Context) => unknown;
}

/** Keys that would reach an object's prototype rather than its own data. */
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** JsonLogic truthiness: like JavaScript's, except that an empty array is false. */
export function truthy(value: unknown): boolean {
  return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

const num = (value: unknown): number => Number(value);

/**
 * Rounds half away from zero at `digits` decimals, without binary drift
 * (1.005 → 1.01, 1.005e-7 at 9 → 1.01e-7); negative digits round to tens,
 * hundreds (1234, -2 → 1200). NaN and Infinity come back as they are, never
 * as 0, and so does a value the shift by `digits` would overflow.
 */
export function roundTo(value: number, digits = 0): number {
  if (!Number.isFinite(value)) return value;
  // Shift the decimal exponent of the shortest decimal form, never multiply by 10^digits.
  const shift = (x: number, by: number) => {
    const [mantissa = "", exponent = ""] = x.toExponential().split("e");
    return Number(`${mantissa}e${Number(exponent) + by}`);
  };
  const rounded = shift(Math.round(shift(Math.abs(value), digits)), -digits);
  return Number.isFinite(rounded) ? Math.sign(value) * rounded || 0 : value;
}

/** An ISO date argument; null passes through (a profile answer not given yet). */
function dateArg(value: unknown, op: string): Ymd | null {
  if (value === null || value === undefined) return null;
  const date = parseDate(value);
  if (!date) throw new LogicError(`${op}: ${JSON.stringify(value)} is not an ISO date`);
  return date;
}

function today(env: Env, op: string): Ymd {
  const date = parseDate(env.today);
  if (!date) throw new LogicError(`${op}: no date for today`);
  return date;
}

function lookup(data: unknown, path: string): unknown {
  if (path === "") return data;
  let node = data;
  for (const segment of path.split(".")) {
    if (FORBIDDEN_KEYS.has(segment)) throw new LogicError(`var: "${segment}" cannot be read`);
    if (node === null || typeof node !== "object" || !Object.hasOwn(node, segment)) {
      return undefined;
    }
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
}

/**
 * The period key `ledger` reads: `current_year`/`current_quarter`/`current_month` resolve against
 * today.
 */
function ledgerKey(key: unknown, env: Env): string {
  switch (key) {
    case "current_year":
      return yearKey(today(env, "ledger"));
    case "current_quarter":
      return quarterKey(today(env, "ledger"));
    case "current_month":
      return monthKey(today(env, "ledger"));
    default:
      return String(key);
  }
}

function isHoliday(date: Ymd, env: Env): boolean {
  const list = env.holidays?.(date.year);
  if (!list) {
    throw new LogicError(`add_business_days: no public holidays recorded for ${date.year}`);
  }
  return list.includes(formatDate(date));
}

const period = (op: string, unit: (date: Ymd) => string): Operation => ({
  min: 1,
  max: 1,
  run: ([value]) => {
    const date = dateArg(value, op);
    return date && unit(date);
  },
});

const compare =
  (test: (a: unknown, b: unknown) => boolean): Operation["run"] =>
  (args) =>
    args.length === 3 ? test(args[0], args[1]) && test(args[1], args[2]) : test(args[0], args[1]);

export const OPERATIONS: Readonly<Record<string, Operation>> = Object.freeze({
  // --- JsonLogic -----------------------------------------------------------
  var: {
    min: 0,
    max: 2,
    run: ([path = "", fallback = null], { data }) => {
      const value = lookup(data, String(path));
      return value === undefined || value === null ? fallback : value;
    },
  },
  // Loose equality is JsonLogic's own (`1 == "1"`); `===` is there for exact checks.
  "==": { min: 2, max: 2, run: ([a, b]) => a == b },
  "!=": { min: 2, max: 2, run: ([a, b]) => a != b },
  "===": { min: 2, max: 2, run: ([a, b]) => a === b },
  "!==": { min: 2, max: 2, run: ([a, b]) => a !== b },
  "!": { min: 1, max: 1, run: ([a]) => !truthy(a) },
  "!!": { min: 1, max: 1, run: ([a]) => truthy(a) },
  and: {
    min: 1,
    lazy: true,
    run: (args, { evaluate }) => {
      let value: unknown;
      for (const arg of args) {
        value = evaluate(arg);
        if (!truthy(value)) return value;
      }
      return value;
    },
  },
  or: {
    min: 1,
    lazy: true,
    run: (args, { evaluate }) => {
      let value: unknown;
      for (const arg of args) {
        value = evaluate(arg);
        if (truthy(value)) return value;
      }
      return value;
    },
  },
  if: {
    min: 1,
    lazy: true,
    run: (args, { evaluate }) => {
      for (let i = 0; i + 1 < args.length; i += 2) {
        if (truthy(evaluate(args[i]))) return evaluate(args[i + 1]);
      }
      return args.length % 2 === 1 ? evaluate(args[args.length - 1]) : null;
    },
  },
  // Two arguments compare; three test "between" (exclusive with <, inclusive with <=).
  "<": { min: 2, max: 3, run: compare((a, b) => (a as number) < (b as number)) },
  "<=": { min: 2, max: 3, run: compare((a, b) => (a as number) <= (b as number)) },
  ">": { min: 2, max: 2, run: ([a, b]) => (a as number) > (b as number) },
  ">=": { min: 2, max: 2, run: ([a, b]) => (a as number) >= (b as number) },
  "+": { min: 1, run: (args) => args.reduce<number>((sum, a) => sum + num(a), 0) },
  "*": { min: 1, run: (args) => args.reduce<number>((product, a) => product * num(a), 1) },
  "-": { min: 1, max: 2, run: ([a, b]) => (b === undefined ? -num(a) : num(a) - num(b)) },
  "/": { min: 2, max: 2, run: ([a, b]) => num(a) / num(b) },
  "%": { min: 2, max: 2, run: ([a, b]) => num(a) % num(b) },
  min: { min: 1, run: (args) => Math.min(...args.map(num)) },
  max: { min: 1, run: (args) => Math.max(...args.map(num)) },
  cat: { min: 1, run: (args) => args.map((a) => (a === null ? "" : String(a))).join("") },
  in: {
    min: 2,
    max: 2,
    run: ([needle, haystack]) =>
      Array.isArray(haystack)
        ? haystack.includes(needle)
        : typeof haystack === "string" && haystack.includes(String(needle)),
  },

  // --- Helpino -------------------------------------------------------------
  year: period("year", yearKey),
  quarter: period("quarter", quarterKey),
  month: period("month", monthKey),
  months_since: {
    min: 1,
    max: 2,
    run: ([from, to], { env }) => {
      const start = dateArg(from, "months_since");
      if (!start) return null;
      const end = to === undefined ? today(env, "months_since") : dateArg(to, "months_since");
      return end && monthsBetween(start, end);
    },
  },
  add_months: {
    min: 2,
    max: 2,
    run: ([value, n]) => {
      const date = dateArg(value, "add_months");
      return date && formatDate(addMonths(date, Math.trunc(num(n))));
    },
  },
  ledger: {
    min: 2,
    max: 2,
    run: ([name, key], { env }) => env.ledgers?.[String(name)]?.[ledgerKey(key, env)] ?? 0,
  },
  last_day_of_month_after_quarter: {
    min: 0,
    max: 0,
    needs: "period",
    run: (_args, { env }) => {
      const end = parseDate(env.period?.end);
      if (!end) throw new LogicError("last_day_of_month_after_quarter: no period to schedule");
      return formatDate(lastDayOfMonth(addMonths({ ...end, day: 1 }, 1)));
    },
  },
  add_business_days: {
    min: 2,
    max: 2,
    run: ([value, n], { env }) => {
      let date = dateArg(value, "add_business_days");
      if (!date) return null;
      const count = Math.trunc(num(n));
      const step = count < 0 ? -1 : 1;
      for (let left = Math.abs(count); left > 0;) {
        date = addDays(date, step);
        const day = weekday(date);
        if (day !== 0 && day !== 6 && !isHoliday(date, env)) left -= 1;
      }
      return formatDate(date);
    },
  },
  round: {
    min: 1,
    max: 2,
    run: ([value, digits = 0]) => {
      const x = num(value);
      const places = num(digits);
      if (!Number.isFinite(x)) throw new LogicError(`round: ${String(value)} is not a number`);
      if (!Number.isInteger(places)) {
        throw new LogicError(`round: digits must be a whole number (got ${String(digits)})`);
      }
      return roundTo(x, places);
    },
  },
});

export const NOT_AN_EXPRESSION =
  "not an expression: an object needs exactly one operation as its key";

/**
 * The operation a node (an object) calls: its name, arguments and spec, or why
 * it cannot run — the evaluator throws it, the checker reports it. `spec`
 * absent: nothing to run at all; `arity` set: the operation, with the wrong
 * number of arguments.
 */
export function resolve(node: object): {
  name?: string;
  args: unknown[];
  spec?: Operation;
  problem?: string;
} {
  const keys = Object.keys(node);
  if (keys.length !== 1) return { args: [], problem: NOT_AN_EXPRESSION };
  const name = keys[0] as string;
  const raw = (node as Record<string, unknown>)[name];
  const args = Array.isArray(raw) ? raw : [raw];
  const spec = Object.hasOwn(OPERATIONS, name) ? OPERATIONS[name] : undefined;
  if (!spec) return { name, args, problem: `unknown operation "${name}"` };
  if (args.length < spec.min || (spec.max !== undefined && args.length > spec.max)) {
    return { name, args, spec, problem: `${name} ${arityText(spec)}, got ${args.length}` };
  }
  return { name, args, spec };
}

/** Evaluates a JsonLogic expression against `data`. Throws LogicError on what cannot run. */
export function evaluate(expression: JsonLogic, data: unknown, env: Env = {}): unknown {
  const run = (node: JsonLogic): unknown => {
    if (Array.isArray(node)) return node.map(run);
    if (node === null || typeof node !== "object") return node;
    const { args, spec, problem } = resolve(node);
    if (problem !== undefined || !spec) throw new LogicError(problem);
    return spec.run(spec.lazy ? args : args.map(run), { data, env, evaluate: run });
  };
  return run(expression);
}

function arityText({ min, max }: Operation): string {
  const count = (n: number) => `${n} argument${n === 1 ? "" : "s"}`;
  if (max === undefined) return `takes at least ${count(min)}`;
  if (min === max) return `takes ${count(min)}`;
  return `takes ${min} to ${count(max)}`;
}
