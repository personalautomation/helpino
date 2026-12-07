import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    // Playwright specs run with `pnpm e2e`, not Vitest.
    exclude: ["e2e/**", "node_modules/**", ".next/**"],
  },
});
