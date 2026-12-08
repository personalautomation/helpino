# Helpino

A free, multilingual, privacy-first **anti-procrastinator**: it reminds you about complex or boring
obligations (taxes, social security, residency, …) and helps you get them done step by step,
without mistakes, while your personal data stays on your own device. Starts in Portugal.

**Status:** pilot in development. The plan lives in
[GitHub issues](https://github.com/personalautomation/helpino/issues) — start from
[the pilot epic](https://github.com/personalautomation/helpino/issues/1).

## Development

Requires Node 26 and pnpm (version pinned in `package.json`).

```bash
pnpm install        # also installs chromium for Playwright and the git hooks
pnpm dev            # the web app on http://localhost:3000
pnpm check          # format, lint, types, content, unit tests, build — what CI runs
pnpm content:check  # validate content/ (docs/instruction-format.md §7)
pnpm content:build  # content/<country>/ → build/content/<country>.json
pnpm content:shotlist [--placeholders]   # regenerate content/<country>/shot-list.md
pnpm e2e            # Playwright smoke tests
```

Layout: `apps/web` (Next.js PWA), `content/` (tasks, instructions, glossary per country),
`packages/content-schema` (content format and pipeline), `packages/rules-engine`, `packages/ui`. Design docs are in `docs/`, decisions in `context/decisions.md`.

## License

[MIT](LICENSE)
