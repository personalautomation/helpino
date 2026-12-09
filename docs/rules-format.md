# Rules format (v0.3)

How Helpino turns **life events** recorded by the user into **obligations, running totals and
deadlines** — on the user's device, with deterministic code and no AI.

Design goals:
- **One event, many consequences.** "I received a payment" updates Segurança Social income,
  the IVA exemption threshold, the fatura-recibo task and next year's IRS summary at once.
- **Rules are data**, versioned per country and tax year, reviewed via PR like instructions.
- **Portable and safe:** conditions and formulas use [JsonLogic](https://jsonlogic.com/)
  (no `eval`, same result in browser, server and tests).
- **Every number has a source.**

## 1. Local data model (on the device)

```
profile        answers to onboarding questions (e.g. independent_activity, activity_start,
               iva_regime, has_accountant, client_locations)
events         append-only ledger of life events (payment_received, activity_started, …)
ledgers        running totals derived from events (e.g. ss_income_services[2026-Q1])
tasks          task instances created by triggers, schedules and alerts (see instruction-format.md)
```

The event ledger is the source of truth; ledgers and tasks can always be rebuilt by replaying
events through the rules of the matching tax year (`replay` in `@helpino/rules-engine`, §5).
This makes rule fixes safe: after a rule change, replay and show the user what changed — the
output is deterministic and task instances have stable ids, so two replays can be compared.

## 2. Events

Event types are declared per country; the app renders a simple form for each.

```yaml
# content/pt/events/payment_received.yaml
id: payment_received
fields:
  date:          { type: date, required: true }
  amount:        { type: money, currency: EUR, required: true }   # amount received, as on the receipt
  category:      { type: enum, values: [services, goods, rent, other], default: services }
  client_type:   { type: enum, values: [company_pt, individual_pt, abroad_eu, abroad_non_eu] }
  has_invoice:   { type: boolean, default: false }
```

A field's `type` is one of `date`, `money` (needs `currency`), `enum` (needs `values`), `boolean`,
`string` or `number`; `default` must be one of an enum's `values`. The file name is the event id.

The user-facing form asks simple questions ("Who paid you?" → *A company in Portugal / A person
in Portugal / Someone abroad*), never field names. They live in `events/strings/<locale>.yaml`:

```yaml
payment_received:
  title: I got paid
  fields:
    client_type:
      question: Who paid you?
      help: …                     # optional
      values:
        company_pt: A company in Portugal
```

English needs the title, every field's question and every enum value's label.

## 3. Rule files

```yaml
# content/pt/rules/2026/ss-independent.yaml
id: pt.ss-independent
country: pt
tax_year: 2026
status: unverified
sources:
  - id: ss-guia-independentes
    url: https://www.seg-social.pt/ptss/pssd/documento/cmc1xyfxz00dekl2ynxz676sw
    checked_on: null

params:                                   # every param cites a source  [VERIFY all]
  contribution_rate:            { value: 0.214, source: ss-guia-independentes }
  relevant_income_share_services: { value: 0.70, source: ss-guia-independentes }
  min_monthly_contribution_eur: { value: 20,  source: ss-guia-independentes }
  first_year_exemption_months:  { value: 12,  source: ss-guia-independentes }

applies_when:
  "==": [{ "var": "profile.independent_activity" }, true]

on_event:
  - event: payment_received
    when: { "==": [{ "var": "event.category" }, "services"] }
    update:
      - ledger: ss_income_services                                  # gross, as declared quarterly
        key: { "quarter": [{ "var": "event.date" }] }               # custom op, e.g. "2026-Q1"
        add: { "var": "event.amount" }
      - ledger: ss_relevant_income                                  # basis for the estimate
        key: { "quarter": [{ "var": "event.date" }] }
        add: { "*": [{ "var": "event.amount" }, { "var": "params.relevant_income_share_services" }] }

schedules:                                # obligations that recur regardless of events
  - task: pt.ss-quarterly-declaration
    every: quarter
    due: { "last_day_of_month_after_quarter": [] }                    # Jan/Apr/Jul/Oct  [VERIFY]
    prefill:
      income_services: { "ledger": ["ss_income_services", { "var": "period.key" }] }
  - task: pt.ss-monthly-payment
    every: month
    window: { from_day: 10, to_day: 20, month_offset: 1 }             # [VERIFY]
    skip_when:                                  # first 12 months exempt; no start answered: none
      and:
        - { "var": "profile.activity_start" }
        - "<": [{ "months_since": [{ "var": "profile.activity_start" }, { "var": "period.start" }] },
                { "var": "params.first_year_exemption_months" }]
    prefill:                                                          # see the file for the formula
      estimated_amount: { "round": [ … , 2] }
```

A schedule makes one task instance per period (`every`: month, quarter or year) of its tax year
that has started by today, unless `skip_when` holds. Its due date is the last day of `window`
(`from_day`–`to_day` of the month `month_offset` months after the period's last month, both
returned) or the `due` expression — one of the two, never both; `prefill` is evaluated with the final ledgers. Schedule
expressions read `period.key` (`2026-Q1`), `period.start` and `period.end` (ISO dates); any
other `period.*` is a check error.

```yaml
# content/pt/rules/2026/iva-art53.yaml
id: pt.iva-art53
country: pt
tax_year: 2026
status: unverified
params:
  threshold_eur:            { value: 15000, source: at-civa-art53 }   # [VERIFY]
  immediate_exit_eur:       { value: 18750, source: at-civa-art53 }   # [VERIFY]
applies_when:
  "==": [{ "var": "profile.iva_regime" }, "art53"]
on_event:
  - event: payment_received
    update:
      ledger: iva_turnover_pt
      key: { "year": [{ "var": "event.date" }] }
      add: { "var": "event.amount" }
alerts:
  - id: approaching-threshold                                       # 80 % up to the threshold
    when: { "<=": [{ "*": [{ "var": "params.threshold_eur" }, 0.8] },
                   { "ledger": ["iva_turnover_pt", "current_year"] },
                   { "var": "params.threshold_eur" }] }
  - id: threshold-passed
    when: { ">": [{ "ledger": ["iva_turnover_pt", "current_year"] }, { "var": "params.threshold_eur" }] }
    creates_task: pt.iva-leave-exemption                              # [VERIFY]
  - id: immediate-exit
    when: { ">": [{ "ledger": ["iva_turnover_pt", "current_year"] }, { "var": "params.immediate_exit_eur" }] }
```

Alerts of today's tax year are evaluated against the final ledgers; an active alert with
`creates_task` adds a task instance with no due date.

**Deadline rules.** A task's `due.rule` names a rule with a top-level `due` expression; it is
evaluated with the task's event, the profile and the rule's params, and gives an ISO date:

```yaml
# content/pt/rules/2026/fatura-recibo-due.yaml
id: pt.fatura-recibo.due
params:
  issue_within_business_days: { value: 5, source: civa-art36 }        # [VERIFY]
due:
  add_business_days: [{ "var": "event.date" }, { "var": "params.issue_within_business_days" }]
```

**Rule strings.** Alert texts live in `rules/<year>/strings/<lang>.yaml`, nested by the parts of
the rule id: `pt: { iva-art53: { alerts: { approaching-threshold: { title, body } } } }`. English
must give every alert a title and a body; translations are compared as for tasks. They travel in
the country bundle as `rule_strings.<year>.<lang>`, so the app has the text of every alert replay
returns, and each translation's state as `rule_translation.<year>.<lang>` (`status`,
`reviewed_by`, `stale` and `missing` keys against that year's English, as a task's `translation`),
so the app marks machine-made and stale alert texts as it does task texts.

**Public holidays.** `add_business_days` reads the national holidays of each year it crosses from
`country.yaml` (`public_holidays: { sources, dates: { "2026": [ISO dates] } }`); a year without
dates makes the expression fail, and so the fixtures that reach it.

**What `content:check` enforces:** the rule schema; `id` starting with the country and used once
per tax year (the same `id` in another year's folder is that year's version); `tax_year` matching
the folder; every `params[*].source` declared in the rule's own `sources`; `on_event` naming an
existing event and only its fields; a task's `due.rule` naming a rule whose every version has a
`due` expression (an error otherwise); every expression in rules and tasks (`applies_when`,
`on_event` `when`/`key`/`add`, schedule `due`/`skip_when`/`prefill`, alert `when`, `due`, task
`trigger.when`, instruction variant `when`) checked by the engine — no unknown operation, the
right number of arguments, only declared `params.*`, `event.*` only where an event is applied
(`on_event`, triggers, deadline rules), `period.*` only in schedules and only its `key`,
`start` and `end`, `ledger` naming a ledger some
rule of the country writes, paths and ledger names written out rather than computed — each problem
at its line; English alert texts; a fixture file next to every rule, and every fixture case
replaying as it says (§7). `schedules[*].task` and `alerts[*].creates_task` naming a task that does
not exist yet is a **warning**: tasks may arrive after the rules that schedule them (the SS and IVA
tasks are written in M7, #16). So is a tax year that has rules but no version of a task's
`due.rule`: that year's instances get no due date until it does, and a new year's rules may arrive
one file at a time.

## 4. JsonLogic operations

The engine implements the JsonLogic subset below (jsonlogic.com semantics) and nothing else: every
operation lives in one registry, so a rule file cannot run anything that is not listed here.

Standard: `var` (dot path, optional default; `__proto__`/`constructor`/`prototype` refused),
`==`, `!=` (loose, as in JsonLogic), `===`, `!==`, `!`, `!!` (an empty array is false), `and`,
`or` (short-circuit, return a value), `if` (`[cond, then, cond, then, …, else]`), `<`, `<=` (also
the three-argument "between" form), `>`, `>=`, `+`, `-`, `*`, `/`, `%`, `min`, `max`, `cat`, `in`.

Helpino's own operations:

| Op | Meaning |
|---|---|
| `quarter(date)` / `year(date)` / `month(date)` | Period keys like `2026-Q1`, `2026`, `2026-03` |
| `months_since(date[, ref])` | Whole months from `date` to `ref` (default: today); a month counts once its day is reached |
| `add_months(date, n)` | ISO date `n` months later (earlier if negative), the day clamped to the month's end |
| `ledger(name, key)` | A running total; `current_year`, `current_quarter`, `current_month` resolve against today; 0 when nothing was added |
| `last_day_of_month_after_quarter()` | Deadline helper, schedules only: the last day of the month after the period (Q1 → 30 April) |
| `add_business_days(date, n)` | Skips weekends and the country's public holidays |
| `round(x[, digits])` | Rounds half away from zero, for money; negative `digits` round to tens, hundreds; a value that is not a finite number (`1/0`) or fractional `digits` is an evaluation error, never 0 |

Dates are ISO strings handled as calendar dates (no time zones); a date operation given `null` (a
profile answer not given yet) returns `null`. Adding an operation requires code review and unit
tests (`packages/rules-engine`).

## 5. Replay

`replay({ content, profile, events, today })` → `{ ledgers, tasks, alerts, notices }`. `content`
is the country bundle `content:build` writes. The engine never reads the clock (`today` is an
input) or storage.

1. Events are sorted by date, then id (those without one last), then content, so the input order
   never shows, and get their event type's defaults
   (`category: services`, `has_invoice: false`). An unknown type, a bad date, a missing required
   field, an id another accepted event already has, or an id that is not text leaves the event out
   with a notice; only an accepted event takes its id, so the first one accepted keeps it. A null or empty id counts as none (the rules see no `event.id`), and a field
   stored as null counts as not given (it gets its default).
2. Each event is applied with the rules of **its own tax year** (the year of its date) whose
   `applies_when` holds for the profile; there is no fallback to another year's rules. Each matching
   `on_event` adds `add` to `ledgers[ledger][key]`, rounded to cents. A year without rules gives one
   `no_rules_for_year` notice; the event stays in the ledger and counts once that year's rules
   arrive.
3. Task triggers create an instance per matching event, `<task>@<event key>`, due from its
   deadline rule of the event's year (none → `null` and a `missing_due_rule` notice). The key is
   the event id with `%`, `/` and a leading `#` escaped as `%25`, `%2F`, `%23`, so an invoice
   number like `FR 2026/15` never matches a content or an alert key; notices name the event by
   it too. An id like `2026-Q1` can still equal a period key: only the task id is unique. An
   event without an id is keyed `#<hash>`, a hash of its content, `~2`, `~3`, … for identical
   further ones, so adding other events never renames it.
4. Schedules of every tax year up to today's make their instances, `<task>@<rule>/<period key>` (§3): two rules
   scheduling one task never share an id.
5. Alerts of today's tax year; a created task is `<task>@<rule>/<alert>/<year>`.
6. Tasks are sorted by due date (undated last), then id: the same input gives the same output,
   whatever order the events come in.

An expression that fails at run time (a date that is not one, a year without holidays) is an
`evaluation_error` notice and counts as false or `null`; the rest of the replay still stands.

## 6. Fan-out example

User taps **"I got paid"** → 600 €, services, a company in Portugal, no invoice yet:

| Rule | Effect |
|---|---|
| `pt.fatura-recibo` trigger | Task "Issue a fatura-recibo" appears, due per `pt.fatura-recibo.due` |
| `pt.ss-independent` | `ss_income_services[2026-Q4] += 600` (pre-fills the quarterly declaration); `ss_relevant_income[2026-Q4] += 420` (70 %, for the contribution estimate) |
| `pt.iva-art53` | `iva_turnover_pt[2026] += 600`; alert if ≥ 80 % of the threshold |
| `pt.withholding` (later) | Note: a Portuguese company may withhold IRS — explain what that means [VERIFY] |
| `pt.irs-yearly` (later) | Adds to next year's IRS summary |

All of this happens on the device. Nothing leaves it unless the user turns on sync.

## 7. Testing

Every rule file ships with fixture tests, `<rule>.test.yaml` next to it (rule and fixture files
end in `.yaml`; a `.yml` file under `rules/` is an error). `pnpm content:check`
replays each case with the country's whole content (all rules, tasks and events) and reports every
difference as an error naming the file, the case, the path, the expected and the actual value; a
rule without a fixture file, or a fixture file without a rule, is an error too.

```yaml
# content/pt/rules/2026/ss-independent.test.yaml
- name: services payment adds gross and 70% relevant income to the quarter
  today: 2026-05-15                 # required: the engine never reads the clock
  profile: { independent_activity: true, activity_start: 2025-01-10 }
  events:
    - { type: payment_received, date: 2026-02-03, amount: 1000, category: services }
  expect:                           # only what is listed is compared; each listed item exactly
    ledgers:                        # a listed ledger, whole ({} = nothing added)
      ss_income_services: { 2026-Q1: 1000 }
      ss_relevant_income: { 2026-Q1: 700 }
    tasks:                          # every instance of a listed task ([] = none), by key or in due order
      pt.ss-quarterly-declaration:
        - { key: 2026-Q1, due: 2026-04-30, prefill: { income_services: 1000 } }
        - { key: 2026-Q2, due: 2026-07-31, prefill: { income_services: 0 } }
    alerts: []                      # active alerts of this file's rule, exactly
    notices: []                     # optional: notice codes in order
```

A case that does not list `notices` still fails on an `evaluation_error`. CI runs
`content:check`, so a rule change that breaks its fixtures cannot be merged.
