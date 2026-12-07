# Pilot milestones

The owner reviews the pilot **as a whole** at the end; milestones exist so Claude can write and
review in small, self-contained steps. Each milestone is one branch/PR-sized unit that builds,
passes CI and has its own tests. Order is chosen to retire risk early.

Owner-only actions (Claude cannot do them) are marked 👤.

| # | Milestone | Done when | Depends on |
|---|---|---|---|
| M0 | **Repo & tooling**: pnpm monorepo (`apps/web`, `packages/content-schema`, `packages/rules-engine`, `packages/ui`), TypeScript strict, lint, format, Vitest, Playwright, CI (GitHub Actions) | CI green on an empty app | — |
| M1 | **Content pipeline**: JSON Schemas for task / instruction / strings / glossary / rules; loader; validator (`pnpm content:check`); glossary; **fatura-recibo** EN draft with placeholder screenshots (`status: unverified`) | Validator passes; fixture content renders as JSON | M0 |
| M2 | **Rules engine**: JsonLogic + custom ops, event ledger replay, fixture tests; 2026 rules for SS (independent) and IVA art. 53 (`[VERIFY]` params) | All rule fixtures pass | M1 |
| M3 | **PWA shell**: Next.js App Router, `next-intl` with en/ru/uk/pt-BR/pt-PT, RTL-ready, three layouts (phone/tablet/desktop), instruction pages, public markdown + `llms.txt`, WCAG AA basics, installable PWA, slogan on landing | Playwright screenshots of 3 layouts × 5 locales; Lighthouse PWA/a11y checks | M1 |
| M3s | **Device spike** page: web push in installed PWA, notification actions, passkey + PRF, link opening / storage isolation, Document PiP. 👤 Owner opens it on iPhone + Android and reports | Results recorded in `context/research.md` | M3 |
| M4 | **Local-first app**: IndexedDB store, onboarding profile (4 questions), "I got paid" event → fan-out, month board, task states/actions, "I'm stuck" options | E2E: profile → payment → tasks + totals appear | M2, M3 |
| M5 | **Vault**: passkey-PRF encryption of local data + secrets (NIF, NISS, IBAN, passwords), copy-on-approval with local audit log; backup: export file + opt-in E2E-encrypted server copy | E2E with virtual authenticator; restore from backup works | M4, M3s |
| M6 | **Server (Supabase, free tier)**: reminder schedules ("when + task type" only), action-link tokens, push subscriptions; **Telegram bot** with task buttons; **web push** | Reminder fires in Telegram and push; button changes task state; device syncs on open | M4 |
| M7 | **Remaining content**: SS monthly payment, SS quarterly declaration, IVA (threshold + declaration); machine translations ru/uk/pt-BR/pt-PT with "machine translation" label. 👤 Owner provides real screenshots | All 4 tasks render in 5 locales; validator passes | M1, M3 |
| M8 | **AI integrations**: Core API (REST + OpenAPI), MCP server (Claude connector, ChatGPT app, Gemini app), Custom GPT config (Actions), Gem instructions, one global skill text generated from one source prompt; "Help with this step" prepared prompts | Each integration demo-tested on the cheapest plan available | M2, M6 |
| M9 | **Legal & metrics**: research (regulated tax consulting in PT, GDPR), disclaimer, privacy policy, terms; cookieless analytics + anonymous aggregated "task closed" counters | Pages published in 5 locales; research notes in `context/research.md` | M3 |
| M10 | **Pilot review package**: demo script, seeded demo profile, list of `[VERIFY]` facts with sources for the owner, known issues | 👤 Owner reviews everything together | all |

Owner actions needed along the way:
- 👤 Register **helpino.app** (decided; not done by Claude).
- 👤 Real screenshots from Portal das Finanças / SS Direta (shot list will be produced in M1/M7).
- 👤 Device spike on own iPhone/Android (M3s).
- 👤 Create accounts when needed (GitHub repo, Vercel, Supabase, Telegram bot via BotFather) — Claude prepares exact steps.
