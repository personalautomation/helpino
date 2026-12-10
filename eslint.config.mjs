import { fileURLToPath } from "node:url";
import { defineConfig } from "eslint/config";
import { includeIgnoreFile } from "@eslint/compat";
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Name the extensions: ESLint lints no file matched only by a pattern ending in `/**`.
const WEB = "apps/web/**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}";

export default defineConfig([
  // Packages: plain TypeScript, no React or Next rules.
  {
    files: ["packages/**/*.{ts,tsx}", "*.{ts,mjs}", "scripts/**/*.mjs"],
    extends: [js.configs.recommended, ...tseslint.configs.strict],
  },
  {
    // Root configs and scripts run in Node.
    files: ["*.{ts,mjs}", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
  // The app: Next's own rule sets, scoped to its folder.
  ...[...nextVitals, ...nextTs].map((config) => ({ ...config, files: [WEB] })),
  {
    files: [WEB],
    settings: { next: { rootDir: "apps/web" } },
    // Leaving keys out of a copy (`const { a: _, ...rest } = x`) is not an unused variable.
    rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] },
  },
  {
    // Playwright hands fixtures to tests through a callback named `use`, which
    // the React plugin misreads as the React hook. Nothing in e2e/ renders.
    files: ["apps/web/e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  // ESLint does not read .gitignore itself; without this, generated files left by a
  // local `vercel build` or coverage run would be linted.
  includeIgnoreFile(fileURLToPath(new URL(".gitignore", import.meta.url))),
]);
