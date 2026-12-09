// What the engine reads: rules, tasks, event types and the country, in the
// shape of the country bundle `content:build` writes. The content pipeline
// re-uses these types for its files, so the two packages agree.

/** A JsonLogic expression (docs/rules-format.md §4). */
export type JsonLogic = unknown;

export type Period = "month" | "quarter" | "year";

export interface LedgerUpdate {
  ledger: string;
  key: JsonLogic;
  add: JsonLogic;
}

export interface ScheduleDef {
  task: string;
  every: Period;
  due?: JsonLogic;
  window?: { from_day: number; to_day: number; month_offset?: number };
  prefill?: Record<string, JsonLogic>;
  skip_when?: JsonLogic;
}

export interface AlertDef {
  id: string;
  when: JsonLogic;
  creates_task?: string;
}

export interface RuleDef {
  id: string;
  country: string;
  tax_year: number;
  status: string;
  params?: Record<string, { value: unknown; source: string }>;
  applies_when?: JsonLogic;
  on_event?: { event: string; when?: JsonLogic; update: LedgerUpdate | LedgerUpdate[] }[];
  schedules?: ScheduleDef[];
  alerts?: AlertDef[];
  /** A deadline rule: the date a task named by `due.rule` is due, from its event. */
  due?: JsonLogic;
}

export interface TaskDef {
  id: string;
  applies_when?: JsonLogic;
  trigger?: { event: string; when?: JsonLogic };
  due?: { rule: string };
}

export interface EventFieldDef {
  type: "date" | "money" | "enum" | "boolean" | "string" | "number";
  required?: boolean;
  default?: string | number | boolean;
  values?: string[];
  currency?: string;
}

export interface PublicHolidays {
  /** ISO dates by year (`"2026": [2026-01-01, …]`). */
  dates: Record<string, string[]>;
}

/** The parts of a country bundle the engine reads. */
export interface EngineContent {
  country?: { public_holidays?: PublicHolidays } | undefined;
  events: Record<string, { fields: Record<string, EventFieldDef> }>;
  tasks: Record<string, { task: TaskDef }>;
  /** By tax year, then rule id. */
  rules: Record<string, Record<string, RuleDef>>;
}

/** A recorded life event: its type, its date and the fields of its type. */
export interface LedgerEvent {
  /**
   * Stable id from storage. Task instances it creates are named after it, escaped
   * (`FR 2026/15` → `<task>@FR 2026%2F15`). A missing, null or empty id counts as none: they
   * are named after a hash of the event's content (`<task>@#<hash>`, with `~2`, `~3`, … for
   * identical further ones). When events share an id, the first one accepted in replay order
   * (by date, then content) keeps it and each later one is left out with an `invalid_event`
   * notice, as is an event whose id is not text; an event left out for another reason (an
   * unknown type, a bad date, a missing field) takes no id.
   */
  id?: string | null;
  type: string;
  date: string;
  [field: string]: unknown;
}
