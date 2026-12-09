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
  /**
   * `<task>@<event key>`, `<task>@<rule>/<period key>` or `<task>@<rule>/<alert>/<year>`:
   * stable across replays, so two results can be compared.
   */
  id: string;
  task: string;
  /**
   * The event id with `%`, `/` and a leading `#` escaped (`%25`, `%2F`, `%23`), or
   * `#<hash of its content>` for an event without an id; the period key; or
   * `<rule>/<alert>/<year>`. The escaping keeps an event key apart from a content or an alert
   * key, not from a period key (an event id may be `2026-Q1`): only the id is unique.
   */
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
  /** The key quoted, as notices and errors name the event. */
  label: string;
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

  /** Evaluates; a failure is a notice and counts as null, so one bad rule spoils nothing else. */
  const run = (
    expression: JsonLogic,
    data: Record<string, unknown>,
    where: string,
    period?: PeriodInfo,
  ): unknown => {
    try {
      return evaluate(expression, data, period ? { ...env, period } : env);
    } catch (error) {
      if (!(error instanceof LogicError)) throw error;
      notice("evaluation_error", `${where}: ${error.message}`);
      return null;
    }
  };
  /** Whether a condition holds; an absent condition always does. */
  const holds = (
    expression: JsonLogic | undefined,
    data: Record<string, unknown>,
    where: string,
    period?: PeriodInfo,
  ) => expression === undefined || truthy(run(expression, data, where, period));

  const paramsOf = (rule: RuleDef) =>
    Object.fromEntries(Object.entries(rule.params ?? {}).map(([name, p]) => [name, p.value]));
  // A tax year's rules in id order, with their params: built once per year.
  const byYear = new Map<number, { rule: RuleDef; params: Record<string, unknown> }[]>();
  const rulesOf = (year: number) => {
    let list = byYear.get(year);
    if (!list) {
      const rules = content.rules[String(year)] ?? {};
      list = Object.keys(rules)
        .sort()
        .map((id) => ({ rule: rules[id] as RuleDef, params: paramsOf(rules[id] as RuleDef) }));
      byYear.set(year, list);
    }
    return list;
  };
  // applies_when may read ledgers, which grow as events are applied: evaluated each time.
  const applyingRules = (year: number) =>
    rulesOf(year).filter(({ rule, params }) =>
      holds(rule.applies_when, { profile, params }, `${rule.id} applies_when`),
    );
  const taskList: TaskDef[] = Object.keys(content.tasks)
    .sort()
    .map((id) => content.tasks[id]?.task as TaskDef);

  // 1. Events in a total order: by date, then id, then content, so the input order never shows.
  // An event without an id (or with a null or empty one) is keyed by its content (`#<hash>`,
  // `~2`, `~3`, … for identical further ones), so adding another event never renames it. An id
  // is text and used by one accepted event only. Its key is the id escaped (`%`, `/`, a leading
  // `#`), so it never matches a content key or an alert key (`<rule>/<alert>/<year>`), nor does
  // an event's task id match a content-keyed, a scheduled or an alert-created one.
  const applied: Applied[] = [];
  const keys = new Set<string>(); // keys of accepted events
  const ordered = events.map((raw) => ({ raw, ...eventOrder(raw) }));
  ordered.sort((a, b) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0));
  for (const { raw, content: fields } of ordered) {
    const id = idOf(raw);
    const escaped = typeof id === "string" ? escapeId(id) : undefined;
    const bad =
      id === undefined
        ? undefined
        : escaped === undefined
          ? "is not text"
          : keys.has(escaped)
            ? "is used by another event"
            : undefined;
    if (bad !== undefined) {
      notice(
        "invalid_event",
        `event ${JSON.stringify(escaped ?? id)}: the id ${bad}; it is left out`,
      );
      continue;
    }
    // Only a content key can be taken already: a taken id was refused above.
    const base = escaped ?? `#${hash(fields)}`;
    let key = base;
    for (let n = 2; keys.has(key); n++) key = `${base}~${n}`;
    const label = JSON.stringify(key);
    const type = content.events[raw.type];
    if (!type) {
      notice(
        "unknown_event_type",
        `event ${label}: "${raw.type}" is not an event type of this country`,
      );
      continue;
    }
    const date = parseDate(raw.date);
    const event: LedgerEvent = { ...raw };
    if (id === undefined) delete event.id; // a null or empty id is none, for the rules too
    for (const [field, spec] of Object.entries(type.fields)) {
      // A field stored as null is a field not given: it gets its default.
      if (event[field] == null && spec.default !== undefined) event[field] = spec.default;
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
      notice("invalid_event", `event ${label}: ${what}; it is left out`);
      continue;
    }
    keys.add(key); // only an accepted event takes its key: a broken one never blocks another
    applied.push({ event, date, key, label });
  }

  for (const { event, date, key, label } of applied) {
    // 2. Ledgers, with the rules of the event's own tax year.
    const year = date.year;
    if (rulesOf(year).length === 0) {
      notice(
        "no_rules_for_year",
        `no rules for tax year ${year} yet: events of ${year} change nothing until they arrive`,
      );
    }
    for (const { rule, params } of applyingRules(year)) {
      const data = { event, profile, params };
      rule.on_event?.forEach((handler, index) => {
        if (handler.event !== event.type) return;
        const where = `${rule.id} on_event[${index}] (event ${label})`;
        if (!holds(handler.when, data, `${where} when`)) return;
        for (const { update } of ledgerUpdates(handler)) {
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
      const where = `${task.id} (event ${label})`;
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
    for (const { rule, params } of applyingRules(year)) {
      rule.schedules?.forEach((schedule) => {
        for (const period of periodsOf(year, schedule.every)) {
          if (period.start > today) break;
          const where = `${rule.id} ${schedule.task} ${period.key}`;
          const data = { profile, params, period };
          const skip = schedule.skip_when;
          if (skip !== undefined && holds(skip, data, `${where} skip_when`, period)) continue;
          tasks.push(scheduled(rule.id, schedule, period, data, where));
        }
      });
    }
  }

  function scheduled(
    rule: string,
    schedule: ScheduleDef,
    period: PeriodInfo,
    data: Record<string, unknown>,
    where: string,
  ): TaskInstance {
    const instance: TaskInstance = {
      id: `${schedule.task}@${rule}/${period.key}`,
      task: schedule.task,
      key: period.key,
      due: null,
      rule,
    };
    if (schedule.window) {
      const end = parseDate(period.end) as Ymd;
      const month = addMonths({ ...end, day: 1 }, schedule.window.month_offset ?? 0);
      const day = (n: number) =>
        formatDate({ ...month, day: Math.min(n, daysInMonth(month.year, month.month)) });
      instance.window = { from: day(schedule.window.from_day), to: day(schedule.window.to_day) };
      instance.due = instance.window.to;
    } else if (schedule.due !== undefined) {
      const due = run(schedule.due, data, `${where} due`, period);
      instance.due = typeof due === "string" ? due : null;
    }
    if (schedule.prefill) {
      instance.prefill = Object.fromEntries(
        Object.entries(schedule.prefill).map(([name, expression]) => [
          name,
          run(expression, data, `${where} prefill.${name}`, period),
        ]),
      );
    }
    return instance;
  }

  // 5. Alerts of today's tax year, against the final ledgers.
  for (const { rule, params } of applyingRules(todayDate.year)) {
    for (const alert of rule.alerts ?? []) {
      if (!holds(alert.when, { profile, params }, `${rule.id} alert ${alert.id}`)) continue;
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

/** An event's id; a missing, null or empty one is none (`undefined`). */
function idOf(event: LedgerEvent): unknown {
  const id: unknown = event.id;
  return id === null || id === "" ? undefined : id;
}

/**
 * An event's key from its id: `%` and `/` escaped, and a leading `#`, so it never holds the `/`
 * of an alert key or a scheduled task id nor starts like a content key, and two ids never
 * escape alike.
 */
function escapeId(id: string): string {
  return id.replace(/[%/]/g, (c) => (c === "%" ? "%25" : "%2F")).replace(/^#/, "%23");
}

/** An event's place in the replay order (date, then id, those without one last, then content). */
function eventOrder(event: LedgerEvent): { order: string; content: string } {
  const id = idOf(event);
  // A field stored as null, and a null or empty id, are left out of the content: an event hashes
  // the same however the store writes a field it does not have.
  const entries = Object.entries(event).filter(
    ([name, value]) => value !== null && (name !== "id" || id !== undefined),
  );
  const content = JSON.stringify(entries.sort(([a], [b]) => (a < b ? -1 : 1)));
  const order = typeof id === "string" ? `0${id}` : "1";
  return { order: [String(event.date), order, content].join("\u0000"), content };
}

/** FNV-1a, 32 bits, as 8 hex digits: a short stable name for an event's content. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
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

/** A handler's ledger updates, each with its path under the handler (`update` or `update[i]`). */
export function ledgerUpdates(handler: {
  update: LedgerUpdate | LedgerUpdate[];
}): { update: LedgerUpdate; path: (string | number)[] }[] {
  return Array.isArray(handler.update)
    ? handler.update.map((update, index) => ({ update, path: ["update", index] }))
    : [{ update: handler.update, path: ["update"] }];
}
