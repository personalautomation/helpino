// Calendar dates as ISO strings (YYYY-MM-DD), computed as plain calendar
// arithmetic in UTC: no time zones, and never the clock.

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export interface Ymd {
  year: number;
  /** 1–12. */
  month: number;
  day: number;
}

/** Parses an ISO date; undefined when it is not one (wrong shape or no such day). */
export function parseDate(value: unknown): Ymd | undefined {
  if (typeof value !== "string") return undefined;
  const match = ISO_DATE.exec(value);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return undefined;
  return { year, month, day };
}

export function formatDate({ year, month, day }: Ymd): string {
  return `${String(year).padStart(4, "0")}-${pad(month)}-${pad(day)}`;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** A date `n` months later (earlier when negative), the day clamped to the month's end. */
export function addMonths(date: Ymd, n: number): Ymd {
  const index = date.year * 12 + (date.month - 1) + n;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

export function addDays(date: Ymd, n: number): Ymd {
  const moved = new Date(Date.UTC(date.year, date.month - 1, date.day + n));
  return { year: moved.getUTCFullYear(), month: moved.getUTCMonth() + 1, day: moved.getUTCDate() };
}

/** 0 = Sunday … 6 = Saturday. */
export function weekday(date: Ymd): number {
  return new Date(Date.UTC(date.year, date.month - 1, date.day)).getUTCDay();
}

/** Whole months from `from` to `to`: a month counts once its day of the month is reached. */
export function monthsBetween(from: Ymd, to: Ymd): number {
  const months = (to.year - from.year) * 12 + (to.month - from.month);
  return to.day < from.day ? months - 1 : months;
}

export function lastDayOfMonth(date: Ymd): Ymd {
  return { ...date, day: daysInMonth(date.year, date.month) };
}

export const quarterOf = (date: Ymd): number => Math.floor((date.month - 1) / 3) + 1;

/** Period keys: `2026`, `2026-Q1`, `2026-03`. */
export const yearKey = (date: Ymd): string => String(date.year);
export const quarterKey = (date: Ymd): string => `${date.year}-Q${quarterOf(date)}`;
export const monthKey = (date: Ymd): string => `${date.year}-${pad(date.month)}`;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
