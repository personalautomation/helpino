# Helpino — handoff context

This folder carries everything an executing session needs. Read in this order:

1. [`decisions.md`](decisions.md) — what is decided (confirmed vs proposed). **Source of truth.**
2. [`../docs/plan.md`](../docs/plan.md) — the plan: vision, principles, architecture, phases, risks, metrics, languages, execution order.
3. [`../docs/instruction-format.md`](../docs/instruction-format.md) — tasks, instructions, translations, glossary.
4. [`../docs/rules-format.md`](../docs/rules-format.md) — life events, rules, ledgers.
5. [`research.md`](research.md) — competitors, AI platform limits, app stores/PWA, pilot facts, language data.
6. [`pilot-milestones.md`](pilot-milestones.md) — how the pilot is split into milestones (M0–M10) and what the owner must do.
7. [`interview.md`](interview.md) — the owner's answers in the confirmation interview (filled in progressively).
8. [`open-questions.md`](open-questions.md) — what is still undecided.

Rules for the executing session:
- Talk to the owner in **Russian**; write all repo content (docs, code, comments, commits, PRs) in **English**.
- All decisions are confirmed (interview 2026-12-07). Work autonomously through `pilot-milestones.md`; ask only when blocked.
- Commit locally per milestone (English messages); push only after the owner has created the GitHub repo and said so.
- Facts marked `[VERIFY]` / ⚠️ must be checked against official sources before they reach users.
- Do not register domains, create external accounts, or publish anything without the owner's explicit OK.
