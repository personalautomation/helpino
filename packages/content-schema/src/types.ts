// Shapes of content files once they pass their JSON Schema (../schemas). The
// schemas are the contract; these types only let the cross-file checks read
// the data without casts at every step.

/** A JsonLogic expression. Opaque until the rules engine (M2). */
export type JsonLogic = unknown;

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
}

export interface TaskFile {
  id: string;
  country: string;
  version: number;
  status: "unverified" | "verified" | "deprecated";
  verified_on: string | null;
  verified_by: string[];
  applies_when?: JsonLogic;
  trigger?: { event: string; when?: JsonLogic };
  due?: { rule: string };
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

export interface EventField {
  type: "date" | "money" | "enum" | "boolean" | "string" | "number";
  required?: boolean;
  default?: string | number | boolean;
  values?: string[];
  currency?: string;
}

export interface EventFile {
  id: string;
  fields: Record<string, EventField>;
}

export interface RuleFile {
  id: string;
  country: string;
  tax_year: number;
  status: string;
  sources?: Source[];
  params?: Record<string, { value: unknown; source: string }>;
  applies_when?: JsonLogic;
  on_event?: { event: string; when?: JsonLogic; update: unknown }[];
  schedules?: { task: string; every: string }[];
  alerts?: { id: string; when: JsonLogic; creates_task?: string }[];
}
