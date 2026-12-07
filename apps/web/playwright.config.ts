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
const baseURL = process.env["E2E_BASE_URL"] ?? `http://localhost:${port}`;
const isLocal = new URL(baseURL).hostname === "localhost";
const isCI = Boolean(process.env["CI"]);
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
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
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
