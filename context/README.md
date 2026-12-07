# Helpino — handoff context

This folder carries everything an executing session needs. Read in this order:

1. [`decisions.md`](decisions.md) — what is decided (confirmed vs proposed). **Source of truth.**
2. [`../docs/plan.md`](../docs/plan.md) — the plan: vision, principles, architecture, phases, risks, metrics, languages, execution order.
3. [`../docs/instruction-format.md`](../docs/instruction-format.md) — tasks, instructions, translations, glossary.
4. [`../docs/rules-format.md`](../docs/rules-format.md) — life events, rules, ledgers.
5. [`research.md`](research.md) — competitors, AI platform limits, app stores/PWA, pilot facts, language data.
6. [`interview.md`](interview.md) — the owner's answers in the confirmation interview.

**The plan lives in GitHub issues, not in this folder:** <https://github.com/personalautomation/helpino/issues>.
Start from the pilot epic [#1](https://github.com/personalautomation/helpino/issues/1): milestones (M0–M10) → `task` sub-issues (one PR each),
ordered with "blocked by" links; `owner-action` = only the owner can do it; `decision` = open question.
New tasks, changes of scope and open questions are recorded as issues, never as local files.

Rules for the executing session:
- Talk to the owner in **Russian**; write all repo content (docs, code, comments, commits, PRs) in **English**.
- All decisions are confirmed (interview 2026-12-07). The owner feeds tasks (issues) one by one; do the given issue, ask only when blocked. The owner reviews the pilot as a whole at the end.
- One branch + PR per `task` issue (English, `Closes #N`); keep issue state and dependencies up to date.
- Facts marked `[VERIFY]` / ⚠️ must be checked against official sources before they reach users.
- Do not register domains, create external accounts, or publish anything without the owner's explicit OK.
