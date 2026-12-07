# Instruction format (draft v0.1)

How Helpino stores **tasks** (what the user must do), **instructions** (how to do it, step by
step) and their **translations**. Calculations and life events are described separately in
[rules-format.md](rules-format.md).

Design goals:
- **Hand-holding for non-technical users:** one action per step, a screenshot, a checkpoint,
  branches for common problems.
- **Structure once, text per language:** the language-neutral structure lives in one file;
  every language is a flat file of strings. Translations are pinned to the English source.
- **Country-scoped:** everything lives under `content/<country>/`.
- **Machine-readable for every surface:** the app, the Telegram bot, static markdown for any AI
  chat, and later AI integrations are all generated from the same files.
- **Facts are traceable:** every fact (deadline, rate, legal mention) points to an official source.

## 1. Directory layout

```
content/
  pt/                                   # country (ISO 3166-1 alpha-2, lowercase)
    country.yaml                        # country metadata, official portals, default locale
    glossary/
      terms.yaml                        # language-neutral term ids + official PT form
      en.yaml  ru.yaml  uk.yaml  …      # explanations per language
    tasks/
      fatura-recibo/
        task.yaml                       # task template: trigger, due date, states, actions
        instruction.yaml                # steps: structure, screenshots, branches
        strings/
          en.yaml                       # source text (English)
          ru.yaml  uk.yaml  pt-BR.yaml  pt-PT.yaml
        media/
          step-01.png                   # Portuguese screenshot, personal data masked
          …
    rules/
      2026/
        ss-independent.yaml             # see rules-format.md
        iva-art53.yaml
```

Ids are global: `<country>.<task>` (e.g. `pt.fatura-recibo`), steps are `<task-id>/<step-id>`.
Step ids are **stable**: feedback, A/B variants and translations attach to them. Never renumber;
add new ids and deprecate old ones.

## 2. `task.yaml` — task template

A task template says **when** a task appears on the board, **until when** it must be done,
**which states** it can be in, and **which actions** move it between states.

```yaml
id: pt.fatura-recibo
country: pt
version: 3                       # bumped on every merged change
status: unverified               # unverified | verified | deprecated
verified_on: null                # date of last human verification (ISO date)
verified_by: []                  # reviewer handles

applies_when:                    # JsonLogic over the local profile (see rules-format.md)
  "==": [{ "var": "profile.independent_activity" }, true]

trigger:                         # what creates a task instance
  event: payment_received        # life event (rules-format.md)
  when: { "==": [{ "var": "event.has_invoice" }, false] }

due:
  rule: pt.fatura-recibo.due     # deadline computed by a rule, never hard-coded here  [VERIFY]

states:                          # task-specific states; `done` and `dismissed` are terminal
  - id: todo
  - id: in_progress
  - id: done
    terminal: true
  - id: delegated                # someone else (accountant) does it
    terminal: true
  - id: dismissed                # not applicable this time
    terminal: true

actions:                         # buttons shown in app, notifications and Telegram
  - id: guide_me
    opens: instruction           # starts the step-by-step guide
    sets: in_progress
  - id: issued
    sets: done
  - id: client_issued_it         # e.g. client self-billing (autofaturação) [VERIFY]
    sets: done
  - id: accountant_does_it
    sets: delegated
    remember: true               # offer "always for this task" → profile flag

reminders:                       # reminder policy relative to `due`
  - before: P3D                  # ISO 8601 durations
  - before: P1D
  - on_due: true
  - after: P1D                   # overdue nudges until a terminal state
    repeat: P2D

sources:                         # official sources for every fact used by this task
  - id: at-faturas-recibos
    url: https://www.portaldasfinancas.gov.pt/   # exact page to be filled in [VERIFY]
    checked_on: null
```

Notes:
- Action labels and descriptions live in `strings/<lang>.yaml` (`actions.<id>.label`).
- `remember: true` lets the user turn a one-off answer into a standing preference.
- Action links (`/t/<task-token>/act/<action-id>`) are generated from `actions`.

## 3. `instruction.yaml` — steps

```yaml
task: pt.fatura-recibo
version: 3
portal: at                        # official portal id from country.yaml
estimated_minutes: 5

before_you_start:                 # checklist shown before step 1
  - id: have-login                # "You can log in to Portal das Finanças"
  - id: have-client-nif           # "You know your client's NIF and country"
  - id: have-amount               # "You know the amount you received"

steps:
  - id: open-portal
    kind: navigate                # navigate | click | fill | choose | check | wait | download
    url: https://www.portaldasfinancas.gov.pt/
    screenshot: media/step-01.png
    highlight:                    # overlay drawn on top of the screenshot
      - { shape: rect, x: 0.72, y: 0.04, w: 0.18, h: 0.06 }   # relative coordinates 0..1
    ui_label_pt: "Iniciar Sessão" # exact label on the portal, shown untranslated + translation
    checkpoint: true              # strings: checkpoint = "what you should see now"
    branches:
      - id: forgot-password       # "I don't remember my password"
        goto_task: pt.finances-password-recovery    # another task, or
      - id: asks-for-sms-code
        goto_step: login-2fa      # a step inside this instruction

  - id: open-issue-form
    kind: click
    screenshot: media/step-03.png
    highlight: [{ shape: rect, x: 0.10, y: 0.40, w: 0.30, h: 0.08 }]
    ui_label_pt: "Emitir"
    glossary: [fatura-recibo]     # terms explained inline

  - id: choose-document-type
    kind: choose
    ui_label_pt: "Fatura-Recibo"
    variants:                     # profile-dependent alternatives of the same step
      - when: { "==": [{ "var": "profile.iva_regime" }, "art53"] }
        strings_key: choose-document-type.art53

  # … more steps: fill client NIF, date, description, amount, IVA regime, withholding, issue, download

  - id: done
    kind: check
    completes_with: issued        # final step triggers task action `issued`

stuck_options:                    # shown under every step behind "I'm stuck"
  - show_again
  - help_with_ai                  # opens the user's own AI chat with a prepared prompt
  - screen_looks_different        # flags the step as possibly stale
  - ask_community
```

Step rules:
1. **One action per step.** If the text needs "and then", split the step.
2. **Every step that changes the screen has a screenshot** with a highlight.
3. **Portuguese UI labels stay in Portuguese** (`ui_label_pt`) and get a translation next to them,
   because the user sees Portuguese on the portal.
4. **Checkpoint** after every navigation: "You should now see …".
5. **Branches** cover known problems; anything else goes to `stuck_options`.
6. **No personal data in content.** Screenshots are masked; examples use fake NIFs from the glossary.
7. **No AI-written facts.** Steps and facts are written and verified by people; AI only explains.

## 4. `strings/<lang>.yaml` — text

The English file is the source. Keys mirror ids in `task.yaml` and `instruction.yaml`.

```yaml
# strings/en.yaml
task:
  title: Issue a fatura-recibo
  summary: >-
    When a client pays you for a service, you must issue a fatura-recibo on Portal das Finanças.
actions:
  guide_me: { label: Guide me }
  issued: { label: I issued it }
  client_issued_it: { label: My client issued it }
  accountant_does_it: { label: My accountant does it }
before_you_start:
  have-login: You can log in to Portal das Finanças (NIF and password).
  have-client-nif: You know your client's NIF (tax number) and country.
  have-amount: You know the amount you received.
steps:
  open-portal:
    title: Open Portal das Finanças
    body: Tap the button below. The official tax portal opens in a new tab.
    checkpoint: You see the green Portal das Finanças page with the button {ui_label}.
    branches:
      forgot-password: I don't remember my password
      asks-for-sms-code: It asks for a code from an SMS
```

```yaml
# strings/ru.yaml
_meta:
  source: en
  source_hash: 9f2c…             # hash of the English file this translation was made from
  status: machine                # machine | reviewed
  reviewed_by: []
task:
  title: Выписать fatura-recibo
# …
```

- A translation whose `source_hash` differs from the current English file is **stale**: the
  app shows the English text for changed keys (or a fresh machine translation labelled as such)
  until it is reviewed. Per-key hashes can replace the file hash later if needed.
- Placeholders use ICU MessageFormat (`{ui_label}`, plurals, dates) — rendered by `next-intl`.
- Official terms are never translated inline; they are referenced from the glossary.

## 5. Glossary

```yaml
# glossary/terms.yaml
fatura-recibo:
  official: Fatura-Recibo
  source: at-faturas-recibos
nif:
  official: NIF
  example: "123456789"            # fake, used in examples and screenshots
```

```yaml
# glossary/ru.yaml
fatura-recibo: >-
  Документ, который подтверждает и оказание услуги, и получение оплаты. Выписывается
  на Portal das Finanças.
nif: Налоговый номер (Número de Identificação Fiscal).
```

## 6. Generated outputs

From these files the build produces:

| Output | Used by |
|---|---|
| Instruction pages (3 layouts) | PWA |
| `/i/<country>/<task>/<step>.<lang>.md` + `llms.txt` | Any AI chat, search engines |
| Prepared prompts for "Help with this step" (instruction text only, no personal data) | Help buttons |
| Action button sets per task | App, Telegram bot, web push |
| Core API (REST + OpenAPI) | Later AI integrations |

## 7. Validation (CI)

- Schema check for every YAML file (JSON Schema).
- Every step id in `instruction.yaml` has strings in `en.yaml`.
- Every fact-bearing step or rule references a `sources` entry.
- Screenshots exist and are below a size limit; no unmasked NIF patterns (OCR check, later).
- Translations: report stale and missing keys per language (does not fail the build).
