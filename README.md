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
pnpm e2e            # Playwright tests in three layouts (phone, tablet, desktop)
```

### The web app

| Path                                   | What it is                                                                                                             |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `/`                                    | Sends the visitor to their language: the one they chose, else the browser's, else English                              |
| `/<locale>`                            | Landing page (`en`, `pt-PT`, `pt-BR`, `ru`, `uk`)                                                                      |
| `/<locale>/<country>/<task>`           | Guide overview                                                                                                         |
| `/<locale>/<country>/<task>/<step>`    | Guide step: one per screen on a phone, step list beside it on a tablet, overview and screenshot beside it on a desktop |
| `/i/<country>/<task>/<step>.<lang>.md` | A guide step as public markdown, for AI chats and search engines                                                       |
| `/llms.txt`                            | Index of every published step file                                                                                     |
| `/manifest.webmanifest`, `/sw.js`      | The installable app and its service worker (keeps opened pages for offline use)                                        |

Pages are generated at build time from `content/` through the content pipeline. Interface texts are
in `apps/web/messages/` (see its README); a guide is shown in English until its translation into the
locale is complete and current.

`pnpm e2e` attaches full-page screenshots of the landing page and a guide step, for every locale in
every layout, to its HTML report: open `apps/web/test-results-report/index.html` (in CI, the
`playwright-report` artifact). It also runs Lighthouse's accessibility audits on the landing page
and a guide step in the mobile and desktop form factors; they must all pass. Lighthouse runs only
against localhost, not against deployed previews. Locally, point the tests at a running dev server
with `E2E_BASE_URL=http://localhost:<port>`.

Layout: `apps/web` (Next.js PWA), `content/` (tasks, instructions, glossary per country),
`packages/content-schema` (content format and pipeline), `packages/rules-engine`, `packages/ui`. Design docs are in `docs/`, decisions in `context/decisions.md`.

## License

[MIT](LICENSE)
