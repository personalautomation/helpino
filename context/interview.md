# Confirmation interview (started 2026-12-07)

The owner re-confirms every decision. Answers are recorded verbatim (translated to English where
needed) with the resulting change to `decisions.md`.

## Round 1 — product core

1. **Main promise on the first screen.** Owner: "Делу время — потехе час" (Russian proverb, ≈ "business before pleasure"); translate it into the languages. In essence Helpino is an **anti-procrastinator**: we remind about complex/boring tasks and help get them done. → P7a, `docs/slogan.md`.
2. **Pilot scope.** All four: fatura-recibo, SS monthly payment, SS quarterly declaration, IVA (art. 53 threshold + declaration). → P10.
3. **Client.** PWA now, native later. → A2 confirmed.
4. **Reminder channels with action buttons.** Telegram bot + web push from PWA (email and .ics not chosen). → A13.

Owner, mid-round: "анти прокрастинатор" — re-emphasised as the core idea. → P7a is the primary positioning.

## Round 2 — AI layer and review

1. **Help buttons.** Open the user's own AI chat with a prepared prompt. → A15 confirmed.
2. **Action links.** Yes, in the pilot, with confirmation in Helpino. → A11 confirmed.
3. **Review rules.** Both: facts are never A/B-tested; feedback is never auto-merged. → C4, C5 confirmed.
4. **.ics calendar.** No. → A16; plan updated (trust level 1 without .ics).

Owner, mid-round: "Делу время — потехе час" is **the main slogan**; translate it into the languages. → `docs/slogan.md` marked as main slogan.

## Round 3 — data and privacy

1. **What the server may know for reminders.** Only "when + which task type". → A17.
2. **Secrets vault (passkey PRF).** In the pilot. → A7.
3. **AI integrations for advanced users.** All (Claude, ChatGPT, Gemini) in the pilot. → A10.
4. **Machine translations before review.** Yes, with a label. → C10.

Note from Claude: the pilot is now large (4 tasks × 5 languages, vault, 3 AI integrations, Telegram, web push, action links). Release order inside the pilot to be agreed (Round 4).

## Round 4 — delivery

1. **Pilot release order.** "Decide yourself how to split the pilot so it is convenient for you to write and review; I will check everything together." → P17, GitHub issues (epic #1).
2. **Legal.** Research + disclaimer (lawyer before public launch). → P16.
3. **Domain.** helpino.app now (owner registers). → P15.
4. **Team.** Only owner + Claude until the prototype; then a developer and a translator. → P14.

## Round 5 — technical defaults and execution

1. **Technical proposals** (country-scoped content, structure + per-language strings with PT portal labels, rules as data per tax year with JsonLogic and tests, composite trust rating). Accepted. → C6, C8, C9, A5, A14 confirmed.
2. **Execution mode.** Autonomous; ask only when blocked. → P18.
3. **Code hosting.** Public GitHub, open source. → P19.

Interview complete on 2026-12-07. All decisions in `decisions.md` are confirmed.
