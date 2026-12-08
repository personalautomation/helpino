# Rules format (v0.2)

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
tasks          task instances created by triggers (see instruction-format.md)
```

The event ledger is the source of truth; ledgers and tasks can always be rebuilt by replaying
events through the rules of the matching tax year. This makes rule fixes safe: after a rule
change, replay and show the user what changed.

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
      income_services: { "ledger": ["ss_income_services", { "var": "period.quarter" }] }
  - task: pt.ss-monthly-payment
    every: month
    window: { from_day: 10, to_day: 20, month_offset: 1 }             # [VERIFY]
    skip_when:                                                        # first 12 months exempt
      "<": [{ "months_since": [{ "var": "profile.activity_start" }] },
            { "var": "params.first_year_exemption_months" }]
```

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
  - id: approaching-threshold
    when: { ">=": [{ "ledger": ["iva_turnover_pt", "current_year"] },
                   { "*": [{ "var": "params.threshold_eur" }, 0.8] }] }
  - id: threshold-passed
    when: { ">": [{ "ledger": ["iva_turnover_pt", "current_year"] }, { "var": "params.threshold_eur" }] }
    creates_task: pt.iva-leave-exemption                              # [VERIFY]
```

Alert and task texts live in `strings/<lang>.yaml` next to the rule, like instructions.

What `content:check` enforces (M1; JsonLogic expressions stay opaque until the engine, M2): the
rule schema; `id` starting with the country and used once per tax year (the same `id` in another
year's folder is that year's version); `tax_year` matching the folder; every
`params[*].source` declared in the rule's own `sources`; `on_event` naming an existing event and
only its fields; `schedules[*].task` and `alerts[*].creates_task` naming existing tasks.
`*.test.yaml` files belong to the engine and are skipped.

## 4. Custom JsonLogic operations

A small, tested set of date and ledger helpers is added to JsonLogic:

| Op | Meaning |
|---|---|
| `quarter(date)` / `year(date)` / `month(date)` | Period keys like `2026-Q1`, `2026`, `2026-03` |
| `months_since(date)` | Whole months from date to today |
| `ledger(name, key)` | Read a running total (`current_year`, `current_quarter` allowed) |
| `last_day_of_month_after_quarter()` | Deadline helper |
| `add_business_days(date, n)` | Uses the country's public holiday calendar |

Adding an operation requires code review and unit tests; rule files cannot run arbitrary code.

## 5. Fan-out example

User taps **"I got paid"** → 600 €, services, a company in Portugal, no invoice yet:

| Rule | Effect |
|---|---|
| `pt.fatura-recibo` trigger | Task "Issue a fatura-recibo" appears, due per `pt.fatura-recibo.due` |
| `pt.ss-independent` | `ss_income_services[2026-Q4] += 600` (pre-fills the quarterly declaration); `ss_relevant_income[2026-Q4] += 420` (70 %, for the contribution estimate) |
| `pt.iva-art53` | `iva_turnover_pt[2026] += 600`; alert if ≥ 80 % of the threshold |
| `pt.withholding` (later) | Note: a Portuguese company may withhold IRS — explain what that means [VERIFY] |
| `pt.irs-yearly` (later) | Adds to next year's IRS summary |

All of this happens on the device. Nothing leaves it unless the user turns on sync.

## 6. Testing

Every rule file ships with fixture tests:

```yaml
# content/pt/rules/2026/ss-independent.test.yaml
- name: services payment adds gross and 70% relevant income to the quarter
  profile: { independent_activity: true, activity_start: 2025-01-10 }
  events:
    - { type: payment_received, date: 2026-02-03, amount: 1000, category: services }
  expect:
    ledgers:
      ss_income_services: { 2026-Q1: 1000 }
      ss_relevant_income: { 2026-Q1: 700 }
```

CI replays fixtures for every rule change; a rule PR without tests is rejected.
