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

## 5. Plan and phases

The plan (milestones, tasks, dependencies, owner actions, open questions) lives in
**GitHub issues**: <https://github.com/personalautomation/helpino/issues> — start from the pilot epic
[#1](https://github.com/personalautomation/helpino/issues/1). Post-pilot work is in the "After pilot" milestone.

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
