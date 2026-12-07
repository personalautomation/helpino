# Helpino — Project Plan (draft v0.2, 2026-12-07)

> Status: draft. Items marked **[OPEN]** depend on decisions still being discussed.
> Items marked **[VERIFY]** are facts that must be checked against official sources before use.

## 1. Vision

**Helpino** — an **anti-procrastinator**: a free, multilingual social project that reminds about
complex or boring obligations (taxes, social security, residency, …) and helps non-technical
people get them done without mistakes, while keeping their
personal data on their own device. Starts in **Portugal** (locals and newcomers alike) and is
designed to expand to other countries: every task, rule and glossary is scoped by country.

**Promise to the user (honest version):**
- We do not store your personal data.
- AI sees only what you explicitly approve. Calculations are done by code on your device, not by AI.
- Passwords are never handed to AI. *Optional, only if the user wants it:* an AI agent may act
  on a portal after the user logs in themselves in the AI's built-in browser and watches it work;
  we tell them plainly that the AI then sees what is on those pages.
- Everything personal is stored on your device.
- Instructions are written and verified by people; AI only helps explain them.

## 2. What makes it different

| Typical tax tracker | This project |
|---|---|
| A task is "done / not done" | Each task has its own states and actions (e.g. *Guide me / Issued / No payments this month / My accountant does it*) |
| Data lives on the vendor's servers | Data lives on the user's device (local-first) |
| Portuguese (sometimes English) only | ~20 languages, Portuguese official terms kept and explained |
| Automates, does not teach | Step-by-step guidance with screenshots, checkpoints and "if you see X → do Y" |
| Starts from invoices | **Starts from life events**: one event fans out into every obligation it affects |

### 2.1 Life-event ledger (core concept)

The user records *what happened in their life*; deterministic, versioned rules derive *what they
must do*. Example — **"I received a payment for a service"**:

```
event: payment_received { amount, date, client_country, client_type, has_invoice }
  ├─▶ fatura-recibo task         (if has_invoice = false: remind to issue it)
  ├─▶ Segurança Social           (adds 70% × amount to the quarter's relevant income;
  │                               pre-fills numbers for the quarterly declaration)  [VERIFY]
  ├─▶ IVA art. 53 threshold      (running yearly total vs €15,000 / €18,750 warnings) [VERIFY]
  ├─▶ Withholding note           (if client is a Portuguese company)                [VERIFY]
  └─▶ IRS yearly summary         (feeds next year's IRS task)
```

- The ledger is stored **only on the device** (encrypted).
- Rules are **data in git**, versioned per tax year, reviewed via PR. No AI in calculations.
- Honest note: Artur (appartur.pt) derives IVA/IRS/SS from issued invoices. We differ by
  starting earlier (before an invoice exists), across domains, multilingual and local-first.

## 3. Principles

1. **Progressive trust.** Every level works without the more-trusted ones:
   0 read → 1 local board + web push → 2 optional account/sync → 3 on-device vault → 4 AI integrations → 5 browser extension (late).
2. **No complex actions** asked of the user; heavy hand-holding.
3. **Never charge users.** Social project; running costs are acceptable but kept minimal
   (free tiers first).
4. **English** is the source language for content, code, comments, commits and PRs.
5. **Latest OS/browser versions only.** PWA, no native apps for now.
6. **Three layouts:** phone (one step per screen), tablet (two panes), desktop (board + step panel, floating "on top" mode, QR hand-off to phone).
7. **Accessibility first:** large type, high contrast, WCAG AA.

## 4. Architecture (summary)

```
content repo (git): content/<country>/… instructions + rules + glossary,
                    EN source, translations pinned to source hash
        │ PR + human review
        ▼
Core API (REST/OpenAPI) + static markdown (/i/<id>/<step>.<lang>.md, llms.txt)
        │
        ├─ PWA (Next.js): local-first store (IndexedDB), passkey(PRF)-encrypted vault,
        │                 life-event ledger, rules engine, board, action links
        ├─ Telegram bot: reminders with task-specific buttons
        ├─ Help buttons: open user's own AI chat with a prepared prompt (instruction only)
        └─ later: Claude connector / Custom GPT / Gem, browser extension, native apps
Supabase (optional, later): sync of task states, opt-in E2E-encrypted backup, feedback
```

## 5. Phases

> **Superseded for the pilot by [`../context/pilot-milestones.md`](../context/pilot-milestones.md)**
> (interview 2026-12-07: vault, all AI integrations, Telegram and web push are all in the pilot).
> The phases below remain as the long-term outline.

### Phase 0 — Validation (≈2 weeks)
- [ ] Answer the open questions (§8).
- [ ] iPhone/Android PWA spike: web push in installed PWA, notification actions, passkey + PRF,
      link opening vs storage isolation, Document Picture-in-Picture on desktop.
- [ ] Interview 5–10 target users (non-technical independent workers, 2–3 languages).
- [ ] Legal check: is giving step-by-step tax *information* outside regulated tax consulting? [VERIFY]
- [ ] Verify pilot facts on official sources (SS payment window, quarterly declaration, art. 53, withholding).

### Phase 1 — Content foundation
- [x] `docs/instruction-format.md` (draft v0.1): step = one action, screenshot with annotations,
      PT label + translation, "what you should see", branches, step buttons, task states/actions.
- [x] `docs/rules-format.md` (draft v0.1): events, derived obligations, thresholds per tax year.
- [ ] Pilot instructions (EN, `unverified` → `verified`; screenshots from the owner's real account, personal data masked):
      1. Issue a fatura-recibo
      2. Pay monthly Segurança Social contributions
      3. Submit the quarterly Segurança Social declaration (incl. zero declaration)
- [ ] Glossary of untranslated official terms.

### Phase 2 — MVP app (trust levels 0–1)
- [ ] Public instruction pages (3 layouts, i18n with `next-intl`, RTL-ready).
- [ ] Onboarding profile (4 questions) → personal month board.
- [ ] "I got paid" event → fan-out into tasks and running totals.
- [ ] Task states/actions, action links (confirmed in app).
- [ ] "Help with this step" buttons (prepared prompt, no personal data).
- [ ] Languages: EN (source), RU, UK, pt-BR, pt-PT; architecture ready for ~20.

### Phase 3 — Reminders
- [ ] Optional account, Telegram bot with buttons, web push, email.

### Phase 4 — Vault
- [ ] Passkey-PRF encrypted vault, copy-on-approval, local audit log.
- [ ] Backup, user's choice: encrypted file in own iCloud/Google Drive, or our E2E-encrypted copy (we cannot read it).

### Phase 5 — Growth loop
- [ ] Per-step anonymous feedback → AI-drafted PRs → human review.
- [ ] Trust rating (freshness, reviewer, success rate, sources), per language.
- [ ] More languages; more domains (IRS yearly, IUC, IMI, AIMA renewal).

### Later
- AI integrations (Claude connector, Custom GPT, Gem), browser extension, native apps.

## 5a. Content review pipeline

```
PR (instruction or rule change)
  → AI check against the cited official sources (fetched, not from memory)
  → A/B candidate: served to a share of users, marked "new version"
  → verified by several people (successful completions + reviewer sign-off)
  → merged to main
```
- **Facts** (deadlines, rates, thresholds, legal mentions) are never A/B-tested: they need an
  official source link and a human sign-off before reaching any user.
- **Wording/UX** (step order, screenshots, explanations) is what A/B tests compare.

## 6. Risks

| Risk | Mitigation |
|---|---|
| Content maintenance cost (20 langs × screenshots × yearly law changes) | One PT screenshot with translated overlays; AI-drafted updates + human review; start with few languages |
| Wrong instruction → user fined | Sources + "verified on" date + disclaimer; facts never A/B-tested; AI check against sources + several human verifiers |
| Agent acting in a logged-in portal session (prompt injection, unintended submit/payment) | Opt-in only; agent never submits or pays without the user's own click; warn that AI sees page contents |
| "Do it for me" apps (fiz.co, Artur) win non-technical users | Free, native language, understanding + control, cross-domain life events |
| Local-only data lost with the phone | Passkey sync + user's choice: backup file in own cloud, or our end-to-end encrypted copy |
| Privacy promise broken by AI chats | AI receives personal data only with explicit per-item approval; calculations on device; help buttons send the instruction only |
| Distribution without app stores | Dogfooding + personal invites, Telegram/Facebook groups, freelancer communities, SEO + AI search (public multilingual instruction pages) |
| Gov sites change UI | "Screen looks different" button flags stale steps |

## 7. Success metrics (pilot)
- **100 monthly active users** (people other than the team who close at least one task per month), 3 months after launch.
- Secondary: share of steps completed without "I'm stuck".
- Measured without tracking personal data: cookieless page analytics + anonymous, aggregated
  "task closed" counters (no user id, no amounts).

## 7a. Languages

Source: AIMA, Relatório de Migrações e Asilo 2025 (annex 7.1, top-25 nationalities at 31.12.2025,
via howto.pt; Nepal figure differs between sources) [VERIFY]. Plus Portuguese for locals.

| # | Language | Main communities (residents, end of 2025) | Script / notes |
|---|---|---|---|
| 1 | pt-PT | locals; Angola 99k, Cabo Verde 71k, Guiné-Bissau 52k, São Tomé 42k, Moçambique 15k | official terms source |
| 2 | pt-BR | Brazil 494k | |
| 3 | English (source) | UK 48k, USA 21k; lingua franca for South Asia, NL, DE | |
| 4 | Spanish | Spain 23k, Venezuela 17k, Colombia 13k | |
| 5 | Hindi | India 91k | Devanagari |
| 6 | Ukrainian | Ukraine 85k | Cyrillic |
| 7 | Punjabi | India (large Punjabi share) [VERIFY], Pakistan | Gurmukhi |
| 8 | Nepali | Nepal 53–56k | Devanagari |
| 9 | Bengali | Bangladesh 56k | Bengali script |
| 10 | Urdu | Pakistan 42k | Arabic script, **RTL** |
| 11 | French | France 30k; Algeria, Morocco, part of Guiné-Bissau | |
| 12 | Italian | Italy 42k | |
| 13 | Arabic | Algeria 15k, Morocco 13k | **RTL** |
| 14 | German | Germany 27k | |
| 15 | Chinese (Simplified) | China 26k | Han |
| 16 | Russian | Russia 21k; also many Ukrainians, Moldovans, Central Asians | Cyrillic |
| 17 | Romanian | Romania 18k, Moldova | |
| 18 | Dutch | Netherlands 16k | low priority (high English proficiency) |
| 19–20 | reserved | decided by user feedback; candidates: Gujarati, Tamil, Georgian, Tagalog | |

- Pilot: EN, pt-PT, pt-BR, RU, UK. Next wave by community size: Hindi, Nepali, Bengali, Spanish, Urdu (first RTL).
- Cape Verdean / Guinean Creole are mostly spoken; these communities read Portuguese → pt-PT with simple wording.
- Fonts: Noto family per script; layouts must be RTL-ready from day one.

## 7b. Execution order

Two tracks in parallel (owner has 15+ h/week or a team):

1. **Formats first** (blocks everything): `docs/instruction-format.md`, `docs/rules-format.md`.
2. **Content track:** fatura-recibo instruction (EN draft → owner's screenshots → verification)
   → SS monthly payment → SS quarterly declaration → translations RU/UK/pt-BR/pt-PT.
3. **Tech track:** monorepo skeleton (Next.js, next-intl with 5 locales, three layouts, content
   loader rendering instruction pages) → PWA spike on real iPhone/Android (push, notification
   actions, passkey+PRF, link opening) → local-first store + life-event ledger + month board.
4. Then Phase 3+ as above.

## 8. Open questions
Tracked in conversation; answers will be folded into this plan.
