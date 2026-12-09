// Replays the event ledger through the rules of each event's tax year:
// ledgers, task instances, alerts. Pure: the same input always gives the same
// output, whatever order the events come in (docs/rules-format.md §5).

import {
  addMonths,
  daysInMonth,
  formatDate,
  lastDayOfMonth,
  monthKey,
  parseDate,
  quarterKey,
  yearKey,
  type Ymd,
} from "./dates.ts";
import {
  evaluate,
  LogicError,
  roundTo,
  truthy,
  type Env,
  type Ledgers,
  type PeriodInfo,
} from "./logic.ts";
import type {
  EngineContent,
  JsonLogic,
  LedgerEvent,
  LedgerUpdate,
  Period,
  RuleDef,
  ScheduleDef,
  TaskDef,
} from "./types.ts";

export interface ReplayInput {
  content: EngineContent;
  /** Answers to the onboarding questions. */
  profile: Record<string, unknown>;
  events: readonly LedgerEvent[];
  /** Today's date (ISO): the engine never reads the clock. */
  today: string;
}

export interface TaskInstance {
  /** `<task>@<key>`: stable across replays, so two results can be compared. */
  id: string;
  task: string;
  /** The event id (or `#<index>` in the input), the period key, or `<rule>/<alert>/<year>`. */
  key: string;
  due: string | null;
  window?: { from: string; to: string };
  prefill?: Record<string, unknown>;
  /** The rule that scheduled it or whose alert created it; absent for event triggers. */
  rule?: string;
}

export interface ActiveAlert {
  rule: string;
  alert: string;
}

export type NoticeCode =
  | "unknown_event_type"
  | "invalid_event"
  | "no_rules_for_year"
  | "missing_due_rule"
  | "evaluation_error";

/** Something the replay could not do as asked; the rest of the result still stands. */
export interface Notice {
  code: NoticeCode;
  message: string;
}

export interface ReplayResult {
  ledgers: Ledgers;
  tasks: TaskInstance[];
  alerts: ActiveAlert[];
  notices: Notice[];
}

interface Applied {
  event: LedgerEvent;
  date: Ymd;
  key: string;
}

export function replay({ content, profile, events, today }: ReplayInput): ReplayResult {
  const todayDate = parseDate(today);
  if (!todayDate)
    throw new Error(`replay: today must be an ISO date (got ${JSON.stringify(today)})`);

  const ledgers: Ledgers = {};
  const tasks: TaskInstance[] = [];
  const alerts: ActiveAlert[] = [];
  const notices: Notice[] = [];
  const noticed = new Set<string>();
  const notice = (code: NoticeCode, message: string) => {
    if (noticed.has(`${code} ${message}`)) return;
    noticed.add(`${code} ${message}`);
    notices.push({ code, message });
  };

  const holidays = content.country?.public_holidays?.dates ?? {};
  const env: Env = { today, ledgers, holidays: (year) => holidays[String(year)] };

  /** Evaluates; a failure is a notice and counts as `fallback`, so one bad rule spoils nothing else. */
  const run = (
    expression: JsonLogic,
    data: Record<string, unknown>,
    where: string,
    fallback: unknown = null,
    extra: Partial<Env> = {},
  ): unknown => {
    try {
      return evaluate(expression, data, { ...env, ...extra });
    } catch (error) {
      if (!(error instanceof LogicError)) throw error;
      notice("evaluation_error", `${where}: ${error.message}`);
      return fallback;
    }
  };
  const holds = (expression: JsonLogic | undefined, data: Record<string, unknown>, where: string) =>
    expression === undefined || truthy(run(expression, data, where, false));

  const paramsOf = (rule: RuleDef) =>
    Object.fromEntries(Object.entries(rule.params ?? {}).map(([name, p]) => [name, p.value]));
  const rulesOf = (year: number | string): RuleDef[] =>
    Object.keys(content.rules[String(year)] ?? {})
      .sort()
      .map((id) => content.rules[String(year)]?.[id] as RuleDef);
  const applyingRules = (year: number | string) =>
    rulesOf(year).filter((rule) =>
      holds(rule.applies_when, { profile, params: paramsOf(rule) }, `${rule.id} applies_when`),
    );
  const taskList: TaskDef[] = Object.keys(content.tasks)
    .sort()
    .map((id) => content.tasks[id]?.task as TaskDef);

  // 1. Events, by date; input order breaks ties.
  const applied: Applied[] = [];
  events.forEach((raw, index) => {
    const key = raw.id ?? `#${index}`;
    const type = content.events[raw.type];
    if (!type) {
      notice(
        "unknown_event_type",
        `event ${key}: "${raw.type}" is not an event type of this country`,
      );
      return;
    }
    const date = parseDate(raw.date);
    const event: LedgerEvent = { ...raw };
    for (const [field, spec] of Object.entries(type.fields)) {
      if (event[field] === undefined && spec.default !== undefined) event[field] = spec.default;
    }
    const missing = Object.entries(type.fields)
      .filter(
        ([field, spec]) => spec.required && (event[field] === undefined || event[field] === null),
      )
      .map(([field]) => field);
    if (!date || missing.length > 0) {
      const what = !date
        ? `date ${JSON.stringify(raw.date)} is not an ISO date`
        : `missing ${missing.join(", ")}`;
      notice("invalid_event", `event ${key}: ${what}; it is left out`);
      return;
    }
    applied.push({ event, date, key });
  });
  applied.sort((a, b) => (a.event.date < b.event.date ? -1 : a.event.date > b.event.date ? 1 : 0));

  for (const { event, date, key } of applied) {
    // 2. Ledgers, with the rules of the event's own tax year.
    const year = date.year;
    const rules = rulesOf(year);
    if (rules.length === 0) {
      notice(
        "no_rules_for_year",
        `no rules for tax year ${year} yet: events of ${year} change nothing until they arrive`,
      );
    }
    for (const rule of applyingRules(year)) {
      const data = { event, profile, params: paramsOf(rule) };
      rule.on_event?.forEach((handler, index) => {
        if (handler.event !== event.type) return;
        const where = `${rule.id} on_event[${index}] (event ${key})`;
        if (!holds(handler.when, data, `${where} when`)) return;
        const updates: LedgerUpdate[] = Array.isArray(handler.update)
          ? handler.update
          : [handler.update];
        for (const update of updates) {
          const period = run(update.key, data, `${where} ${update.ledger} key`);
          const amount = run(update.add, data, `${where} ${update.ledger} add`);
          if (period === null || typeof amount !== "number" || !Number.isFinite(amount)) {
            notice(
              "evaluation_error",
              `${where}: ${update.ledger} gets no key or no number to add`,
            );
            continue;
          }
          const ledger = (ledgers[update.ledger] ??= {});
          ledger[String(period)] = roundTo((ledger[String(period)] ?? 0) + amount, 2);
        }
      });
    }

    // 3. Tasks the event triggers.
    for (const task of taskList) {
      if (task.trigger?.event !== event.type) continue;
      const where = `${task.id} (event ${key})`;
      if (!holds(task.applies_when, { profile }, `${where} applies_when`)) continue;
      if (!holds(task.trigger.when, { event, profile }, `${where} trigger.when`)) continue;
      tasks.push({ id: `${task.id}@${key}`, task: task.id, key, due: dueOf(task, event, year) });
    }
  }

  function dueOf(task: TaskDef, event: LedgerEvent, year: number): string | null {
    if (!task.due) return null;
    const rule = content.rules[String(year)]?.[task.due.rule];
    if (rule?.due === undefined) {
      notice(
        "missing_due_rule",
        `${task.id}: deadline rule ${task.due.rule} has no due date for ${year}`,
      );
      return null;
    }
    const due = run(rule.due, { event, profile, params: paramsOf(rule) }, `${rule.id} due`);
    return typeof due === "string" ? due : null;
  }

  // 4. Schedules: one instance per started period of each tax year up to today's.
  const years = Object.keys(content.rules)
    .map(Number)
    .filter((year) => year <= todayDate.year)
    .sort((a, b) => a - b);
  for (const year of years) {
    for (const rule of applyingRules(year)) {
      const params = paramsOf(rule);
      rule.schedules?.forEach((schedule) => {
        for (const period of periodsOf(year, schedule.every)) {
          if (period.start > today) break;
          const data = { profile, params, period };
          const where = `${rule.id} ${schedule.task} ${period.key}`;
          const extra = { period };
          if (
            schedule.skip_when !== undefined &&
            truthy(run(schedule.skip_when, data, `${where} skip_when`, false, extra))
          ) {
            continue;
          }
          tasks.push(scheduled(rule, schedule, period, data, where, extra));
        }
      });
    }
  }

  function scheduled(
    rule: RuleDef,
    schedule: ScheduleDef,
    period: PeriodInfo,
    data: Record<string, unknown>,
    where: string,
    extra: Partial<Env>,
  ): TaskInstance {
    const instance: TaskInstance = {
      id: `${schedule.task}@${period.key}`,
      task: schedule.task,
      key: period.key,
      due: null,
      rule: rule.id,
    };
    if (schedule.window) {
      const end = parseDate(period.end) as Ymd;
      const month = addMonths({ ...end, day: 1 }, schedule.window.month_offset ?? 0);
      const day = (n: number) =>
        formatDate({ ...month, day: Math.min(n, daysInMonth(month.year, month.month)) });
      instance.window = { from: day(schedule.window.from_day), to: day(schedule.window.to_day) };
      instance.due = instance.window.to;
    } else if (schedule.due !== undefined) {
      const due = run(schedule.due, data, `${where} due`, null, extra);
      instance.due = typeof due === "string" ? due : null;
    }
    if (schedule.prefill) {
      instance.prefill = Object.fromEntries(
        Object.entries(schedule.prefill).map(([name, expression]) => [
          name,
          run(expression, data, `${where} prefill.${name}`, null, extra),
        ]),
      );
    }
    return instance;
  }

  // 5. Alerts of today's tax year, against the final ledgers.
  for (const rule of applyingRules(todayDate.year)) {
    const data = { profile, params: paramsOf(rule) };
    for (const alert of rule.alerts ?? []) {
      if (!truthy(run(alert.when, data, `${rule.id} alert ${alert.id}`, false))) continue;
      alerts.push({ rule: rule.id, alert: alert.id });
      if (alert.creates_task !== undefined) {
        const key = `${rule.id}/${alert.id}/${todayDate.year}`;
        tasks.push({
          id: `${alert.creates_task}@${key}`,
          task: alert.creates_task,
          key,
          due: null,
          rule: rule.id,
        });
      }
    }
  }

  // 6. A stable order: tasks by due date (undated last), then id.
  tasks.sort((a, b) => compareDue(a.due, b.due) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { ledgers: sortLedgers(ledgers), tasks, alerts, notices };
}

function compareDue(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

function sortLedgers(ledgers: Ledgers): Ledgers {
  return Object.fromEntries(
    Object.keys(ledgers)
      .sort()
      .map((name) => {
        const ledger = ledgers[name] ?? {};
        return [
          name,
          Object.fromEntries(
            Object.keys(ledger)
              .sort()
              .map((key) => [key, ledger[key] ?? 0]),
          ),
        ];
      }),
  );
}

/** The months, quarters or the year of a tax year, in order. */
export function periodsOf(year: number, every: Period): PeriodInfo[] {
  const span = every === "month" ? 1 : every === "quarter" ? 3 : 12;
  const key = every === "month" ? monthKey : every === "quarter" ? quarterKey : yearKey;
  const periods: PeriodInfo[] = [];
  for (let month = 1; month <= 12; month += span) {
    const start: Ymd = { year, month, day: 1 };
    const end = lastDayOfMonth(addMonths(start, span - 1));
    periods.push({ key: key(start), start: formatDate(start), end: formatDate(end) });
  }
  return periods;
}
