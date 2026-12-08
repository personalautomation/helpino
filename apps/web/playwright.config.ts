import { defineConfig, devices } from "@playwright/test";

// E2E_* names follow the agora project's convention, which sclaude reads.
function countFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) throw new Error(`${name} must be a whole number`);
  return value;
}

const port = Number(process.env["PORT"] ?? 3000);
const isCI = Boolean(process.env["CI"]);
const baseURL = process.env["E2E_BASE_URL"] ?? `http://localhost:${port}`;
const isLocal = new URL(baseURL).hostname === "localhost";
const LAYOUT_SPECS = /(layout|screenshots|keyboard)\.spec\.ts$/;
const outputDir = process.env["E2E_OUTPUT_DIR"] ?? "test-results";

export default defineConfig({
  testDir: "e2e",
  outputDir,
  reporter: [["list"], ["html", { outputFolder: `${outputDir}-report`, open: "never" }]],
  forbidOnly: isCI,
  workers: countFromEnv("E2E_WORKERS", 4),
  retries: countFromEnv("E2E_RETRIES", 0),
  maxFailures: countFromEnv("E2E_MAX_FAILURES", 0),
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // The three layouts (decision A4), all in chromium. Specs about layout run in
  // every one; the rest (routing, markdown, PWA, Lighthouse) only on desktop.
  projects: [
    {
      name: "phone",
      testMatch: LAYOUT_SPECS,
      use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } },
    },
    {
      name: "tablet",
      testMatch: LAYOUT_SPECS,
      use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 } },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } },
    },
  ],
  // Start the app only when testing localhost; a deployed host is used as is.
  ...(isLocal && {
    webServer: {
      // CI tests the production build; locally an already running dev server is reused.
      command: isCI ? `pnpm start --port ${port}` : `pnpm dev --port ${port}`,
      url: baseURL,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  }),
});
