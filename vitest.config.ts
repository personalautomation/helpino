import { defineConfig } from "vitest/config";

// One Vitest run for the whole workspace: every package and app is a project.
// Playwright specs (apps/web/e2e) are not unit tests and are left to `pnpm e2e`.
export default defineConfig({
  test: {
    projects: ["packages/*", "apps/web"],
    // Packages are empty until their milestone; an empty project is not a failure.
    passWithNoTests: true,
  },
});
