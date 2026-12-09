// Static checks of a JsonLogic expression, before anything runs it: the
// content pipeline reports each problem at the expression's line.

import { NOT_AN_EXPRESSION, resolve } from "./logic.ts";
import type { JsonLogic } from "./types.ts";

/** The data roots an expression may read, by where it sits in a rule or task. */
export type Root = "profile" | "params" | "event" | "period";

export interface CheckScope {
  /**
   * Roots available here: `event.*` only where an event is applied, `period.*` only in
   * schedules.
   */
  roots: ReadonlySet<Root>;
  /** Params the rule declares (`params.<name>`). */
  params?: ReadonlySet<string>;
  /** Ledgers some rule of the country writes; undefined skips the check. */
  ledgers?: ReadonlySet<string>;
}

export interface Problem {
  /** Where inside the expression: object keys and array indexes. */
  path: (string | number)[];
  message: string;
}

/** What `period.*` holds in a schedule (logic.ts PeriodInfo). */
const PERIOD_FIELDS: ReadonlySet<string> = new Set(["key", "start", "end"]);

const ROOT_PLACES: Record<Root, string> = {
  profile: "everywhere",
  params: "in rules",
  event: "where an event is applied (on_event, triggers, deadline rules)",
  period: "in schedules",
};

/** Every problem of `expression` in `scope`; empty when it is fine. */
export function checkLogic(expression: JsonLogic, scope: CheckScope): Problem[] {
  const problems: Problem[] = [];
  const report = (path: (string | number)[], message: string) => problems.push({ path, message });

  const walk = (node: JsonLogic, path: (string | number)[]): void => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => walk(item, [...path, index]));
      return;
    }
    if (node === null || typeof node !== "object") return;
    const { name, args, spec, problem } = resolve(node);
    if (name === undefined || !spec) {
      report(name === undefined ? path : [...path, name], problem ?? NOT_AN_EXPRESSION);
      return;
    }
    const at = [...path, name];
    if (problem !== undefined) report(at, problem);
    if (spec.needs === "period" && !scope.roots.has("period")) {
      report(at, `${name} works only in schedules, where there is a period`);
    }
    const argPath = (index: number) =>
      Array.isArray((node as Record<string, unknown>)[name]) ? [...at, index] : at;
    if (name === "var") checkVar(args[0], argPath(0));
    if (name === "ledger") checkLedger(args[0], argPath(0));
    args.forEach((arg, index) => walk(arg, argPath(index)));
  };

  const checkVar = (path: unknown, at: (string | number)[]) => {
    if (path === undefined || path === "") {
      report(at, "var needs a path: rules read named data, not the whole of it");
      return;
    }
    if (typeof path !== "string") {
      report(at, "var: the path must be written out as text, not computed");
      return;
    }
    const [root, name] = path.split(".");
    if (!isRoot(root)) {
      report(
        at,
        `var "${path}": "${root}" is not data a rule can read (profile, params, event, period)`,
      );
    } else if (!scope.roots.has(root)) {
      report(at, `var "${path}": ${root}.* is available only ${ROOT_PLACES[root]}`);
    } else if (root === "params" && !scope.params?.has(name ?? "")) {
      report(at, `var "${path}": the rule declares no param "${name ?? ""}"`);
    } else if (root === "period" && !PERIOD_FIELDS.has(path.slice("period.".length))) {
      report(at, `var "${path}": a period has only key, start and end`);
    }
  };

  const checkLedger = (ledger: unknown, at: (string | number)[]) => {
    if (typeof ledger !== "string") {
      report(at, "ledger: the ledger name must be written out as text, not computed");
    } else if (scope.ledgers && !scope.ledgers.has(ledger)) {
      report(at, `ledger "${ledger}" is written by no rule of this country`);
    }
  };

  walk(expression, []);
  return problems;
}

function isRoot(value: string | undefined): value is Root {
  return value !== undefined && Object.hasOwn(ROOT_PLACES, value);
}
