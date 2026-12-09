# Instruction format (v0.2)

How Helpino stores **tasks** (what the user must do), **instructions** (how to do it, step by
step) and their **translations**. Calculations and life events are described separately in
[rules-format.md](rules-format.md).

The format is enforced: JSON Schemas in `packages/content-schema/schemas/` and the checks of
`pnpm content:check` (§7). This document describes it for people; where the two disagree, the
schemas win and this document is fixed.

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
    shot-list.md                        # generated: screenshots still to take (§3.1)
    glossary/
      terms.yaml                        # language-neutral term ids + official PT form
      en.yaml  ru.yaml  uk.yaml  …      # explanations per language
    events/
      payment_received.yaml             # life event types (rules-format.md §2)
      strings/en.yaml …                 # the questions of the event forms
    tasks/
      fatura-recibo/
        task.yaml                       # task template: trigger, due date, states, actions
        instruction.yaml                # steps: structure, screenshots, branches
        strings/
          en.yaml                       # source text (English)
          ru.yaml  uk.yaml  pt-BR.yaml  pt-PT.yaml
        media/
          open-portal.png               # Portuguese screenshot, personal data masked
          client-nif.svg                # or a placeholder card until it is taken
          …
    rules/
      2026/
        ss-independent.yaml             # see rules-format.md
        iva-art53.yaml
```

`country.yaml` names the country, its `schema_version` (the version of this format, `2` for
v0.2), its `default_locale`, its `locales` (pilot locales only) and its official `portals`
(`id → { name, url }`).

Ids are global: `<country>.<task>` (e.g. `pt.fatura-recibo`), steps are `<task-id>/<step-id>`.
Steps, branches, variants, sources, portals and glossary terms use kebab-case ids; actions,
states, events and event fields use snake_case.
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

A `due.rule` that does not resolve to a rule yet is a warning, not an error: deadline rules may
arrive after the task, which has no due date until they do. A `due.rule` that names a rule
without a `due` expression in some tax year is an error; a tax year that has rules but no version
of it is a warning, as that year's instances get no due date (see rules-format.md §3, deadline
rules).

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
    ui_label_pt: "Iniciar Sessão" # exact label on the portal, shown untranslated + translation
    checkpoint: true              # strings: checkpoint = "what you should see now"
    screenshot:
      file: media/open-portal.svg # relative to the task folder
      status: placeholder         # placeholder (.svg card) | real (.png / .webp)
      shot: pt.fatura-recibo/S01  # stable shot id: <task id>/S<nn>
      page: Portal das Finanças home page        # where the owner takes it
      capture: The home page, logged out, with the "Iniciar Sessão" button.   # for the owner
      mask: Nothing personal is on this page.    # what to hide before saving
      highlight:                  # overlay drawn on top of the screenshot
        - { shape: rect, x: 0.72, y: 0.04, w: 0.18, h: 0.06 }   # relative coordinates 0..1
    branches:
      - id: forgot-password       # "I don't remember my password"
        goto_task: pt.finances-password-recovery    # another task, or
      - id: asks-for-sms-code
        goto_step: login-2fa      # a step inside this instruction, or
      - id: no-sms-arrives        # neither: the branch only explains (its body in strings)

  - id: open-issue-form
    kind: click
    ui_label_pt: "Emitir"
    glossary: [fatura-recibo]     # terms explained inline
    screenshot: { … }

  - id: choose-document-type
    kind: choose
    ui_label_pt: "Fatura-Recibo"
    sources: [at-faturas-recibos] # a step that states a fact cites task.yaml's sources
    variants:                     # profile-dependent alternatives of the same step
      - id: art53                 # texts in strings: steps.<step>.variants.<id>
        when: { "==": [{ "var": "profile.iva_regime" }, "art53"] }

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
2. **Every step that changes the screen has a screenshot** (`navigate`, `click`, `choose`, `fill`,
   `download`), each its own file, ideally with a highlight.
3. **Portuguese UI labels stay in Portuguese** (`ui_label_pt`) and get a translation next to them,
   because the user sees Portuguese on the portal.
4. **Checkpoint** after every navigation: "You should now see …".
5. **Branches** cover known problems; anything else goes to `stuck_options`. A branch has at most
   one target, `goto_step` or `goto_task` (which must exist); without one it only explains.
6. **No personal data in content.** Screenshots are masked; examples use fake NIFs from the glossary.
7. **No AI-written facts.** Steps and facts are written and verified by people; AI only explains.
8. **Facts cite sources.** A step that states a fact lists `sources`; reviewers make sure the list
   is there, the validator that every id resolves.

### 3.1 Screenshots, placeholders and the shot list

Until the owner takes a screenshot, the step points to a **placeholder card**: an SVG showing
"Screenshot pending", the shot number and the `capture` text. `pnpm content:shotlist
--placeholders` writes the cards that are missing and never overwrites an existing file.

`pnpm content:shotlist` writes `content/<country>/shot-list.md` from every `screenshot`: a
checklist with the shot number, task and step, portal page, what to capture, what to mask and the
file name to save as. It is committed; `content:check` fails when it no longer matches the
instructions. To replace a placeholder: save the PNG under the given name, set `status: real` and
`file` to it, delete the card, and regenerate the list.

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
    title: Open Portal das Finanças    # required for every step
    body: Tap the button below. The official tax portal opens in a new tab.
    ui_label: Log in                   # translation of ui_label_pt, required when it is set
    checkpoint: You see the green Portal das Finanças page with the button {ui_label}.
    branches:
      forgot-password:
        label: I don't remember my password
      no-sms-arrives:
        label: No SMS arrives
        body: Wait a few minutes, then ask for a new code.   # required: the branch goes nowhere
  choose-document-type:
    title: Choose Fatura-Recibo
    variants:
      art53:
        body: You are exempt from IVA, so …   # any of title, body, checkpoint
```

English must hold the text of every step (`title`, plus `checkpoint` and `ui_label` where the step
needs them), before-you-start item, action and branch, and nothing else: an unknown key is an
error. In step texts, `{ui_label}` is the only argument, and only on steps with `ui_label_pt`;
outside the step texts — in task, glossary and event strings alike — no argument is defined.

```yaml
# strings/ru.yaml
_meta:
  source: en
  status: machine                # machine | reviewed
  reviewed_by: []
_hashes:                         # per key: hash of the English text it was made from
  task.title: 3f1a9c0b2d4e       # first 12 hex digits of SHA-256 of the English string
  steps.open-portal.title: 8e07c51a9b13
task:
  title: Выписать fatura-recibo
# …
```

- Translations are pinned **per key** (decision C8): each translated text records in `_hashes`
  the hash of its own English text, so an English edit marks only that text stale. The helper
  `hashStrings()` of `@helpino/content-schema/pipeline` computes the hashes; M7 writes them when it
  adds translations. Nothing stamps them by hand, which would mark stale text as fresh.
- `content:check` compares each key and reports it as **stale** (English changed, or no hash),
  **missing** (not translated) or **orphan** (no longer in English). These are warnings, never
  errors (decision C10). The bundle carries the stale and missing keys per locale, and the app
  shows a guide in a translation only when it has none: otherwise the whole guide is shown in
  English with a "not translated yet" notice, and no markdown file is published in that language
  (§6), so English text never passes for the translation and outdated text never passes for
  current. (M7 may replace this with a fresh machine translation labelled as such.) Glossary
  translations carry no such state: a term a locale does not explain is explained in English,
  marked as English.
- The English file has no `_meta` or `_hashes`; a translation must have `_meta`. Translation file
  names are pilot locales listed in the country's `locales`, and a translated text uses only the
  arguments of its English text (in task strings, stale and orphan keys, which the app replaces
  with English, are only warned about; glossary and event translations have no such fallback, so
  every key is checked).
- Placeholders use ICU MessageFormat (`{ui_label}`, plurals, dates) — rendered by `next-intl`.
- Official terms are never translated inline; they are referenced from the glossary.

## 5. Glossary

```yaml
# glossary/terms.yaml
sources:                          # the glossary declares its own sources
  - id: at-info
    url: https://info.portaldasfinancas.gov.pt/
    checked_on: null
terms:
  fatura-recibo:
    official: Fatura-Recibo       # the official form, exactly as the authority writes it
    source: at-info               # required
  nif:
    official: NIF
    source: at-info
    example: "999999990"          # fake, used in examples and screenshots
```

Every term has an English explanation in `glossary/en.yaml`. `example` values are the only 9- or
11-digit numbers allowed anywhere in content: `content:check` refuses anything that looks like a
real NIF or NISS: written together, also when a full stop follows it or a comma joins it to another
(`245678901,123456789`); or in groups of three (`123 456 789`, separated by spaces, no-break spaces,
full stops or hyphens) when its check digit is valid, since phone numbers are written the same way
(`300 502 502`). Digits that are part of a decimal (`0,123456789`), of a longer code joined by full
stops or hyphens (`PT-2025-123-456-789`, `217 206 700-1`) or of a phone number with its
international prefix (`+351 217 206 700`, `(+351) …`, `"+351 …"`, `+34 …`, `+420 …`: only the
country codes listed in `PHONE_CODES` of `check.ts`, so `+100 …` is no prefix, and a phone with a
code not listed there that is refused by chance has its code added; right after a bare `+`, only
`351` followed by the phone's last group, with the same separator throughout, is read as a phone, so
after another three-digit code (`+421 000 678 123`, also with hyphens) a valid NIF made of the code
and the digits after it is refused, and the phone is grouped otherwise, `+420 24 567 12 34`; before
a longer run (`+351 234 500 912 345`) such a NIF is refused too: put no further group of three or
more digits after the phone's nine digits; a run joined by full stops, `+421.000.678.123`, is read
as a code and not checked; of the `00` forms only `00351`, since `0034` or `001` reads as a document
number) are not one. A number next to it after a space is a separate number (`Passo 2 123 456 789`),
so a longer number grouped with spaces is refused when a valid NIF sits in it, even after a prefix
(`+351 100 123 456 789`); a phone number refused by chance is written with its international prefix,
such as `+351`.

```yaml
# glossary/ru.yaml
fatura-recibo: >-
  Документ, который подтверждает и оказание услуги, и получение оплаты. Выписывается
  на Portal das Finanças.
nif: Налоговый номер (Número de Identificação Fiscal).
```

## 6. Generated outputs

`pnpm content:build` validates first and refuses broken content, then writes one JSON bundle per
country, `build/content/<country>.json` (not committed): `schema_version`, `country`, `glossary`
(sources, terms, explanations per locale), `events`, `tasks` (task, instruction, strings per locale,
translation state per locale) and `rules` (by tax year, then id). Media paths are relative to `content/`; keys are sorted
and there are no timestamps, so the same content gives the same bytes.

From the bundle the app builds:

| Output | Used by |
|---|---|
| Instruction pages (3 layouts) — built in M3 | PWA |
| `/i/<country>/<task>/<step>.<lang>.md` + `llms.txt` — built in M3 | Any AI chat, search engines |
| Prepared prompts for "Help with this step" (instruction text only, no personal data) | Help buttons |
| Action button sets per task | App, Telegram bot, web push |
| Core API (REST + OpenAPI) | Later AI integrations |

## 7. Validation (CI)

`pnpm content:check` runs in `pnpm check` and in CI, and prints one line per finding
(`file:line: what is wrong`) and a summary. Errors fail it:

- every YAML file against its schema (all objects closed: a misspelt key fails);
- folder names, ids and the files a task needs (`task.yaml`, `instruction.yaml`, `strings/en.yaml`);
- English strings complete and without unknown keys (§4);
- references: `goto_step`, `goto_task`, `completes_with`, `opens`, `sets`, glossary terms, sources,
  `trigger.event` and the `event.<field>` it reads, rule events and tasks;
- screenshots: present for every step that changes the screen, existing, under 500 KB, one file and
  one unique shot id each; a checkpoint on every `navigate` step;
- `shot-list.md` equals what `pnpm content:shotlist` would write;
- no identifier numbers other than the glossary's fake examples.

Warnings do not fail it: rules that do not exist yet, the count of placeholder screenshots, stale,
missing and orphan translation keys, and the count of `[VERIFY]` markers. An OCR check for
unmasked NIFs in real screenshots comes later.
