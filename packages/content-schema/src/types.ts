// Shapes of content files once they pass their JSON Schema (../schemas). The
// schemas are the contract; these types only let the cross-file checks read
// the data without casts at every step. Rules, tasks and event fields share
// their shape with the rules engine, which reads them.

import type {
  EventFieldDef,
  JsonLogic,
  PublicHolidays,
  RuleDef,
  TaskDef,
} from "@helpino/rules-engine";

export type { JsonLogic };

export interface Source {
  id: string;
  url: string;
  checked_on: string | null;
  note?: string;
}

export interface CountryFile {
  schema_version: number;
  id: string;
  name: string;
  default_locale: string;
  locales: string[];
  portals: Record<string, { name: string; url: string }>;
  public_holidays?: PublicHolidays & { sources: Source[] };
}

export interface TaskFile extends TaskDef {
  country: string;
  version: number;
  status: "unverified" | "verified" | "deprecated";
  verified_on: string | null;
  verified_by: string[];
  states: { id: string; terminal?: boolean }[];
  actions: { id: string; opens?: "instruction"; sets?: string; remember?: boolean }[];
  reminders?: Record<string, unknown>[];
  sources: Source[];
}

export const SCREEN_CHANGING_KINDS = ["navigate", "click", "choose", "fill", "download"] as const;

export type StepKind = (typeof SCREEN_CHANGING_KINDS)[number] | "check" | "wait";

export interface Screenshot {
  file: string;
  status: "placeholder" | "real";
  shot: string;
  page: string;
  capture: string;
  mask: string;
  highlight?: { shape: "rect"; x: number; y: number; w: number; h: number }[];
}

export interface Step {
  id: string;
  kind: StepKind;
  url?: string;
  ui_label_pt?: string;
  checkpoint?: boolean;
  screenshot?: Screenshot;
  glossary?: string[];
  sources?: string[];
  branches?: { id: string; goto_step?: string; goto_task?: string }[];
  variants?: { id: string; when: JsonLogic }[];
  completes_with?: string;
}

export interface InstructionFile {
  task: string;
  version: number;
  portal: string;
  estimated_minutes: number;
  before_you_start?: { id: string }[];
  steps: Step[];
  stuck_options?: string[];
}

/** A strings file: nested texts, plus `_meta` and `_hashes` in translations. */
export type StringsFile = Record<string, unknown>;

export interface TranslationMeta {
  source: "en";
  status: "machine" | "reviewed";
  reviewed_by: string[];
}

export interface GlossaryFile {
  sources: Source[];
  terms: Record<string, { official: string; source: string; example?: string }>;
}

export type EventField = EventFieldDef;

export interface EventFile {
  id: string;
  fields: Record<string, EventField>;
}

export interface RuleFile extends RuleDef {
  sources?: Source[];
}

/** One case of a rule's fixture file (`<rule>.test.yaml`), see docs/rules-format.md §6. */
export interface RuleTestCase {
  name: string;
  today: string;
  profile?: Record<string, unknown>;
  events: { type: string; date: string; [field: string]: unknown }[];
  expect: {
    ledgers?: Record<string, Record<string, number>>;
    tasks?: Record<string, Record<string, unknown>[]>;
    alerts?: string[];
    notices?: string[];
  };
}
