# Decision log

Status: **confirmed** = said by the owner; **proposed** = suggested by Claude, not yet confirmed.
Dates are absolute. Newest changes are appended; superseded decisions are struck through, not deleted.

## Product

| # | Decision | Status | Date |
|---|---|---|---|
| P1 | Name: **Helpino** (international, simple, youthful; helpino.app/.io/.org were free on 2026-12-07, not registered) | confirmed | 2026-12-07 |
| P2 | Social project for **everyone** in Portugal (locals and newcomers), later other countries | confirmed | 2026-12-07 |
| P3 | **Never charge users.** Running costs acceptable but minimal. Ads: not considered for now | confirmed | 2026-12-07 |
| P4 | Core value: tasks with **task-specific states/actions** (e.g. IRS: *Guide me / Done / Nothing to declare*), not just "done" | confirmed | 2026-12-07 |
| P5 | Core value: **local life-event ledger** — one event (e.g. payment received) fans out into many obligations (SS, IVA threshold, fatura-recibo, IRS) | confirmed | 2026-12-07 |
| P6 | Target users: **non-technical**, distrustful of AI; heavy hand-holding, no complex actions | confirmed | 2026-12-07 |
| P7 | Positioning: we talk about AI openly, but the message is "**avoid mistakes** + **control over your personal data** (stored on your device)" | confirmed | 2026-12-07 |
| P7a | **Primary positioning / product category:** Helpino is an **anti-procrastinator** (owner re-emphasised 2026-12-07; P7 privacy/no-mistakes message is supporting): we remind about complex/boring obligations and help get them done. **Main slogan: "Делу время — потехе час"** (idiomatic equivalent per language, see `../docs/slogan.md`) | confirmed | 2026-12-07 |
| P8 | Privacy promise: "**AI sees only what you approve**"; calculations are code on the device; passwords never given to AI | confirmed | 2026-12-07 |
| P9 | Optional (only if the user wants): AI agent acts on a portal after the user logs in themselves in the AI's built-in browser | confirmed | 2026-12-07 |
| P10 | Pilot domain: **monthly obligations of trabalhador independente**: fatura-recibo, SS monthly payment, SS quarterly declaration, **IVA (art. 53 threshold tracker + declaration for non-exempt)** | confirmed (interview) | 2026-12-07 |
| P11 | Pilot success metric: **100 monthly active users** 3 months after launch | confirmed | 2026-12-07 |
| P12 | First users: dogfooding + personal invites, Telegram/Facebook groups, freelancer communities, SEO + AI search | confirmed | 2026-12-07 |
| P13 | Owner has atividade independente open → real screenshots from owner's account (masked) | confirmed | 2026-12-07 |
| P14 | Capacity: 15+ h/week. Team: **owner + Claude until the prototype**; later a developer and a translator join | confirmed (interview) | 2026-12-07 |
| P15 | Domain: **helpino.app** is the main domain, to be registered now by the owner | confirmed (interview) | 2026-12-07 |
| P16 | Legal: Claude researches (regulated tax consulting in PT, GDPR) and drafts disclaimer + privacy policy; a lawyer before public launch | confirmed (interview) | 2026-12-07 |
| P18 | Execution session works **autonomously** through M0–M10, local git commits per milestone; asks only when blocked (owner action needed or undecided question) | confirmed (interview) | 2026-12-07 |
| P19 | Code: **public GitHub repository, open source** (license to be chosen) | confirmed (interview) | 2026-12-07 |
| P20 | **GitHub issues are the source of truth for the plan** (repo `personalautomation/helpino`); tasks are PR-sized, fed to Claude one by one; the owner reviews only the end result. Local plan duplicates removed | confirmed | 2026-12-07 |
| P21 | License: **MIT** (repository code and content) | confirmed | 2026-12-07 |
| P17 | Pilot is split into milestones chosen by Claude for convenient writing/review (GitHub issues, epic #1); the owner reviews **everything together** at the end | confirmed (interview) | 2026-12-07 |

## Content

| # | Decision | Status | Date |
|---|---|---|---|
| C1 | **English** is the source language for content and for everything technical (code, comments, commits, PRs). Chat with the owner is in Russian | confirmed | 2026-12-07 |
| C2 | Instructions/skills live in **git**, changes via **PR** | confirmed | 2026-12-07 |
| C3 | Review: AI checks PR (against cited official sources) → **A/B candidate** → verified by several people → merged to main | confirmed | 2026-12-07 |
| C4 | Facts (deadlines, rates, thresholds) are never A/B-tested; need official source + human sign-off | confirmed (interview) | 2026-12-07 |
| C5 | Per-step feedback → AI-drafted PR → human review; never auto-merge; feedback treated as untrusted input | confirmed (interview) | 2026-12-07 |
| C6 | Composite **trust rating** per instruction and per language (freshness, reviewer, success rate, sources) | confirmed (interview) | 2026-12-07 |
| C7 | ~20 languages (see research.md §Languages). Pilot: **EN, pt-PT, pt-BR, RU, UK** | confirmed | 2026-12-07 |
| C8 | Structure once, text per language; translations pinned to English source hash; Portuguese UI labels kept untranslated + translation | confirmed (interview) | 2026-12-07 |
| C10 | Machine (AI) translations are shown before native review, with a "machine translation, being reviewed" label and a "show English original" button | confirmed (interview) | 2026-12-07 |
| C9 | Content scoped by country: `content/<country>/…` | confirmed (interview) | 2026-12-07 |

## Architecture

| # | Decision | Status | Date |
|---|---|---|---|
| A1 | Stack: **Next.js**, Postgres (**Supabase**), **Vercel**; NestJS only if really needed | confirmed | 2026-12-07 |
| A2 | **PWA-first**, native apps later (App Store $99/yr, Google Play $25 + 12 testers × 14 days) | confirmed (interview) | 2026-12-07 |
| A3 | Latest OS/browser versions only | confirmed | 2026-12-07 |
| A4 | **Three layouts**: phone, tablet, desktop | confirmed | 2026-12-07 |
| A5 | **Progressive trust** levels 0–5; each works without the more-trusted ones | confirmed (interview) | 2026-12-07 |
| A6 | **Local-first**: personal data and ledger on device; server optional (sync) | confirmed | 2026-12-07 |
| A7 | Own vault (no 1Password/Bitwarden integration). In PWA: key derived from **passkey (WebAuthn PRF)**. **Vault is in the pilot** | confirmed (interview) | 2026-12-07 |
| A8 | Backup: **user's choice** — file in own iCloud/Google Drive, or our E2E-encrypted copy | confirmed | 2026-12-07 |
| A9 | Must work on **free** (preferably) or cheapest paid plans of ChatGPT/Claude/Gemini; MCP is not the only channel | confirmed | 2026-12-07 |
| A10 | **Core API** + adapters (in-chat app on MCP, Custom GPT/Gem, static markdown + llms.txt, action links, Telegram); "one global skill" + instructions as data. **All AI integrations (Claude, ChatGPT, Gemini) are in the pilot** | confirmed (interview) | 2026-12-07 |
| A11 | **Action links** (signed task token, confirmed in app) so any AI chat can change task state — **in the pilot** | confirmed (interview) | 2026-12-07 |
| A12 | Browser extension only at a **late stage** | confirmed | 2026-12-07 |
| A13 | Reminder channels: **Telegram bot** (buttons on all platforms) + **web push from PWA**. Email not chosen | confirmed (interview) | 2026-12-07 |
| A14 | Rules as data per tax year, JsonLogic, replayable event ledger, fixture tests | confirmed (interview) | 2026-12-07 |
| A15 | "Help with this step" buttons open the user's own AI chat with a prepared prompt (instruction only, no personal data); no built-in AI in the pilot | confirmed (interview) | 2026-12-07 |
| A17 | Server knows only **"when + which task type"** for reminders (e.g. "20 Dec, SS payment"); no amounts, NIF or client names. Button presses in the bot change status server-side; the device pulls on open | confirmed (interview) | 2026-12-07 |
| A16 | **No .ics calendar.** Account-free reminders only via web push (push subscription is stored server-side without personal data) | confirmed (interview) | 2026-12-07 |
