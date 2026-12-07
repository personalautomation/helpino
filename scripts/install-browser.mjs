// `postinstall`: the chromium build the installed @playwright/test asks for.
//
// Each Playwright release wants its own browser build, and the version moves by
// a Dependabot pull request. Without this, the first install after such a bump
// leaves the new build undownloaded and the e2e suite fails until somebody runs
// the install by hand. (Pattern taken from the agora project.)
//
// Not in CI or on Vercel: CI installs the browser in its own step, and Vercel
// runs no browser tests. A failed download (offline) does not fail the install.
import { spawnSync } from "node:child_process";

if (process.env.CI || process.env.VERCEL) process.exit(0);

const run = spawnSync(
  "pnpm",
  ["--filter", "@helpino/web", "exec", "playwright", "install", "chromium"],
  { stdio: "inherit" },
);
if (run.status !== 0) {
  console.warn(
    "postinstall: chromium for Playwright was not installed — run: pnpm --filter @helpino/web exec playwright install chromium",
  );
}
