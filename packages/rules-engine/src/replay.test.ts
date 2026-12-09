import { describe, expect, it } from "vitest";
import { periodsOf, replay, type ReplayInput } from "./replay.ts";
import type { EngineContent, LedgerEvent, RuleDef } from "./types.ts";

const rule = (year: number, extra: Partial<RuleDef>): RuleDef => ({
  id: "zz.income",
  country: "zz",
  tax_year: year,
  status: "unverified",
  params: { share: { value: 0.7, source: "s" } },
  applies_when: { "==": [{ var: "profile.active" }, true] },
  on_event: [
    {
      event: "paid",
      when: { "==": [{ var: "event.category" }, "services"] },
      update: [
        {
          ledger: "income",
          key: { quarter: [{ var: "event.date" }] },
          add: { var: "event.amount" },
        },
        {
          ledger: "relevant",
          key: { quarter: [{ var: "event.date" }] },
          add: { "*": [{ var: "event.amount" }, { var: "params.share" }] },
        },
      ],
    },
  ],
  ...extra,
});

const content: EngineContent = {
  country: { public_holidays: { dates: { "2026": ["2026-04-03"] } } },
  events: {
    paid: {
      fields: {
        date: { type: "date", required: true },
        amount: { type: "money", required: true },
        category: { type: "enum", values: ["services", "goods"], default: "services" },
        has_invoice: { type: "boolean", default: false },
      },
    },
  },
  tasks: {
    "zz.invoice": {
      task: {
        id: "zz.invoice",
        applies_when: { "==": [{ var: "profile.active" }, true] },
        trigger: { event: "paid", when: { "==": [{ var: "event.has_invoice" }, false] } },
        due: { rule: "zz.invoice.due" },
      },
    },
  },
  rules: {
    "2026": {
      "zz.income": rule(2026, {
        schedules: [
          {
            task: "zz.declare",
            every: "quarter",
            due: { last_day_of_month_after_quarter: [] },
            prefill: { income: { ledger: ["income", { var: "period.key" }] } },
          },
          {
            task: "zz.pay",
            every: "month",
            window: { from_day: 10, to_day: 20, month_offset: 1 },
            skip_when: { "<": [{ months_since: ["2025-06-01", { var: "period.start" }] }, 12] },
          },
        ],
        alerts: [
          {
            id: "big",
            when: { ">": [{ ledger: ["income", "current_quarter"] }, 1500] },
            creates_task: "zz.review",
          },
        ],
      }),
      "zz.invoice.due": {
        id: "zz.invoice.due",
        country: "zz",
        tax_year: 2026,
        status: "unverified",
        due: { add_business_days: [{ var: "event.date" }, 5] },
      },
    },
  },
};

const events: LedgerEvent[] = [
  { id: "a", type: "paid", date: "2026-02-03", amount: 1000 },
  { id: "b", type: "paid", date: "2026-04-01", amount: 600.1, has_invoice: true },
  { id: "c", type: "paid", date: "2026-01-20", amount: 200.2, category: "goods" },
  { id: "d", type: "paid", date: "2026-03-31", amount: 0.1 },
  { id: "e", type: "paid", date: "2026-03-31", amount: 0.2 },
];

const base: ReplayInput = { content, profile: { active: true }, events, today: "2026-05-15" };

describe("replay", () => {
  it("adds each matching event to its period's ledgers, rounded to cents", () => {
    const { ledgers } = replay(base);
    expect(ledgers).toEqual({
      income: { "2026-Q1": 1000.3, "2026-Q2": 600.1 },
      relevant: { "2026-Q1": 700.21, "2026-Q2": 420.07 },
    });
  });

  it("creates a trigger's task with its deadline rule's due date, and none for an invoiced payment", () => {
    const invoice = replay(base).tasks.filter((task) => task.task === "zz.invoice");
    expect(invoice.map(({ id, due }) => ({ id, due }))).toEqual([
      { id: "zz.invoice@c", due: "2026-01-27" },
      { id: "zz.invoice@a", due: "2026-02-10" },
      { id: "zz.invoice@d", due: "2026-04-08" },
      { id: "zz.invoice@e", due: "2026-04-08" },
    ]);
  });

  it("schedules every started period, with due dates, windows, skips and final prefills", () => {
    const tasks = replay(base).tasks.filter((task) => task.rule === "zz.income");
    expect(tasks.filter((task) => task.task === "zz.declare")).toEqual([
      {
        id: "zz.declare@zz.income/2026-Q1",
        task: "zz.declare",
        key: "2026-Q1",
        due: "2026-04-30",
        prefill: { income: 1000.3 },
        rule: "zz.income",
      },
      {
        id: "zz.declare@zz.income/2026-Q2",
        task: "zz.declare",
        key: "2026-Q2",
        due: "2026-07-31",
        prefill: { income: 600.1 },
        rule: "zz.income",
      },
    ]);
    // Activity from June 2025: January–May 2026 are inside the first 12 months but June is not started.
    expect(tasks.filter((task) => task.task === "zz.pay")).toEqual([]);
    const later = replay({ ...base, today: "2026-07-02" }).tasks.filter((t) => t.task === "zz.pay");
    expect(later).toEqual([
      {
        id: "zz.pay@zz.income/2026-06",
        task: "zz.pay",
        key: "2026-06",
        due: "2026-07-20",
        window: { from: "2026-07-10", to: "2026-07-20" },
        rule: "zz.income",
      },
      expect.objectContaining({ key: "2026-07", window: { from: "2026-08-10", to: "2026-08-20" } }),
    ]);
  });

  it("evaluates today's alerts against the final ledgers and creates their task", () => {
    const quiet = replay(base);
    expect(quiet.alerts).toEqual([]);
    const loud = replay({
      ...base,
      events: [...events, { type: "paid", date: "2026-05-01", amount: 1000 }],
    });
    expect(loud.alerts).toEqual([{ rule: "zz.income", alert: "big" }]);
    expect(loud.tasks.at(-1)).toEqual({
      id: "zz.review@zz.income/big/2026",
      task: "zz.review",
      key: "zz.income/big/2026",
      due: null,
      rule: "zz.income",
    });
  });

  it("gives the same output for the events in any order", () => {
    const expected = JSON.stringify(replay(base));
    const shuffled = [events[3], events[1], events[4], events[0], events[2]] as LedgerEvent[];
    expect(JSON.stringify(replay({ ...base, events: shuffled }))).toBe(expected);
    expect(JSON.stringify(replay({ ...base, events: [...events].reverse() }))).toBe(expected);
    // Events without an id too: their `#<hash>` key comes from their content, not their place.
    const idless = events.map((event) => {
      const copy: LedgerEvent = { ...event };
      delete copy.id;
      return copy;
    });
    const once = JSON.stringify(replay({ ...base, events: idless }));
    expect(JSON.stringify(replay({ ...base, events: [...idless].reverse() }))).toBe(once);
  });

  it("does nothing for a profile the rules do not apply to", () => {
    const result = replay({ ...base, profile: { active: false } });
    expect(result).toEqual({ ledgers: {}, tasks: [], alerts: [], notices: [] });
  });

  it("uses each event's own tax year, and notices a year without rules", () => {
    const result = replay({
      ...base,
      today: "2027-02-01",
      events: [{ id: "n", type: "paid", date: "2027-01-05", amount: 50 }],
    });
    expect(result.ledgers).toEqual({});
    expect(result.notices.map((n) => n.code)).toEqual(["no_rules_for_year", "missing_due_rule"]);
    expect(result.tasks.find((task) => task.id === "zz.invoice@n")?.due).toBeNull();
    // 2026 schedules are all there; 2027 has no rules, so none of its own.
    expect(result.tasks.filter((t) => t.task === "zz.declare").map((t) => t.key)).toEqual([
      "2026-Q1",
      "2026-Q2",
      "2026-Q3",
      "2026-Q4",
    ]);
  });

  it("leaves out events it cannot read, with a notice each, and keeps going", () => {
    const result = replay({
      ...base,
      events: [
        { type: "gift", date: "2026-02-01" },
        { type: "paid", date: "2026-02-30", amount: 5 },
        { type: "paid", date: "2026-02-01" },
        { type: "paid", date: "2026-02-01", amount: 5 },
      ],
    });
    expect(result.notices.map((notice) => notice.message)).toEqual([
      expect.stringMatching(/^event "#[0-9a-f]{8}": "gift" is not an event type of this country$/),
      expect.stringMatching(/^event "#[0-9a-f]{8}": missing amount; it is left out$/),
      expect.stringMatching(/^event "#[0-9a-f]{8}": date "2026-02-30" is not an ISO date; it is/),
    ]);
    expect(result.ledgers["income"]).toEqual({ "2026-Q1": 5 });
    expect(result.tasks.find((t) => t.task === "zz.invoice")?.id).toMatch(
      /^zz\.invoice@#[0-9a-f]{8}$/,
    );
  });

  it("keys an event without an id by its content, so other events never rename its tasks", () => {
    const invoiceIds = (list: LedgerEvent[]) =>
      replay({ ...base, events: list })
        .tasks.filter((t) => t.task === "zz.invoice")
        .map((t) => t.id);
    const late: LedgerEvent = { type: "paid", date: "2026-03-01", amount: 10 };
    const [alone] = invoiceIds([late]);
    const withEarlier = invoiceIds([{ type: "paid", date: "2026-02-01", amount: 7 }, late]);
    expect(withEarlier).toContain(alone);
    // Two identical events still get two tasks, the second one `~2`.
    expect(invoiceIds([late, { ...late }])).toEqual([alone, `${alone}~2`]);
  });

  it("leaves out an event whose id is taken or not text, and escapes the rest in task ids", () => {
    const result = replay({
      ...base,
      events: [
        { id: "x", type: "gift", date: "2026-01-01" }, // left out: does not take "x"
        { id: "x", type: "paid", date: "2026-02-01", amount: 1 },
        { id: "x", type: "paid", date: "2026-02-02", amount: 2 },
        { id: "#0", type: "paid", date: "2026-02-03", amount: 4 },
        { id: "FR 2026/15", type: "paid", date: "2026-02-04", amount: 8 },
        { id: 7, type: "paid", date: "2026-02-05", amount: 16 } as unknown as LedgerEvent,
        { id: null, type: "paid", date: "2026-02-06", amount: 32 } as unknown as LedgerEvent,
        { id: "", type: "paid", date: "2026-02-07", amount: 64 },
        { id: "50%", type: "paid", date: "2026-02-08", amount: 128 },
      ],
    });
    expect(result.notices.map((notice) => notice.message)).toEqual([
      'event "x": "gift" is not an event type of this country',
      'event "x": the id is used by another event; it is left out',
      "event 7: the id is not text; it is left out",
    ]);
    // Ids with `#`, `/` or `%` count; a null or empty id counts as none, under a content key.
    expect(result.ledgers["income"]).toEqual({ "2026-Q1": 237 });
    const invoices = result.tasks.filter((t) => t.task === "zz.invoice").map((t) => t.id);
    expect(invoices).toEqual(
      expect.arrayContaining(["zz.invoice@x", "zz.invoice@%230", "zz.invoice@FR 2026%2F15"]),
    );
    expect(invoices).toContain("zz.invoice@50%25");
    expect(invoices.filter((id) => /^zz\.invoice@#[0-9a-f]{8}$/.test(id))).toHaveLength(2);
    // The key is escaped too, so it never reads as a content key or an alert key.
    const keys = result.tasks.filter((t) => t.task === "zz.invoice").map((t) => t.key);
    expect(keys).toEqual(expect.arrayContaining(["%230", "FR 2026%2F15", "50%25"]));
  });

  it("names an event by its escaped key in notices, apart from a content key", () => {
    const result = replay({
      ...base,
      events: [
        { id: "#0", type: "gift", date: "2026-02-01" },
        { id: "#0", type: "paid", date: "2026-02-02", amount: 1 },
        { id: "#0", type: "paid", date: "2026-02-03", amount: 2 },
      ],
    });
    expect(result.notices.map((notice) => notice.message)).toEqual([
      'event "%230": "gift" is not an event type of this country',
      'event "%230": the id is used by another event; it is left out',
    ]);
  });

  it("hashes a null or empty id as no id, so the stored form never renames a task", () => {
    const invoiceId = (event: LedgerEvent) =>
      replay({ ...base, events: [event] }).tasks.find((t) => t.task === "zz.invoice")?.id;
    const event = { type: "paid", date: "2026-02-06", amount: 32 };
    const none = invoiceId(event);
    expect(invoiceId({ ...event, id: null } as unknown as LedgerEvent)).toBe(none);
    expect(invoiceId({ ...event, id: "" })).toBe(none);
    // A field stored as null is a field not given: same hash, and it gets its default.
    const stored = { ...event, category: null, has_invoice: null } as unknown as LedgerEvent;
    expect(invoiceId(stored)).toBe(none);
    expect(replay({ ...base, events: [stored] }).ledgers["income"]).toEqual({ "2026-Q1": 32 });
  });

  it("shows the rules no id for an event with a null or empty one", () => {
    const seen = (event: LedgerEvent) =>
      replay({
        ...base,
        content: {
          ...content,
          tasks: {
            ...content.tasks,
            "zz.noid": {
              task: {
                id: "zz.noid",
                trigger: { event: "paid", when: { "==": [{ var: "event.id" }, null] } },
              },
            },
          } as EngineContent["tasks"],
        },
        events: [event],
      }).tasks.some((t) => t.task === "zz.noid");
    const event = { type: "paid", date: "2026-02-06", amount: 32 };
    expect(seen(event)).toBe(true);
    expect(seen({ ...event, id: "" })).toBe(true);
    expect(seen({ ...event, id: "z" })).toBe(false);
  });

  it("turns an expression that fails into a notice, not a crash", () => {
    const broken: EngineContent = {
      ...content,
      country: {},
    };
    const result = replay({ ...base, content: broken });
    expect(result.notices).toContainEqual({
      code: "evaluation_error",
      message: "zz.invoice.due due: add_business_days: no public holidays recorded for 2026",
    });
    expect(result.tasks.find((task) => task.id === "zz.invoice@a")?.due).toBeNull();
  });

  it("refuses a today that is not a date", () => {
    expect(() => replay({ ...base, today: "today" })).toThrow("today must be an ISO date");
  });
});

describe("periodsOf", () => {
  it("splits a year into months, quarters or itself", () => {
    expect(periodsOf(2028, "month")[1]).toEqual({
      key: "2028-02",
      start: "2028-02-01",
      end: "2028-02-29",
    });
    expect(periodsOf(2026, "quarter").map((p) => `${p.key} ${p.start}..${p.end}`)).toEqual([
      "2026-Q1 2026-01-01..2026-03-31",
      "2026-Q2 2026-04-01..2026-06-30",
      "2026-Q3 2026-07-01..2026-09-30",
      "2026-Q4 2026-10-01..2026-12-31",
    ]);
    expect(periodsOf(2026, "year")).toEqual([
      { key: "2026", start: "2026-01-01", end: "2026-12-31" },
    ]);
  });
});
