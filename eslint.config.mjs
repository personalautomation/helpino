import { defineConfig, globalIgnores } from "eslint/config";
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Name the extensions: a pattern ending in `/**` does not make ESLint lint a file,
// so with "apps/web/**" alone none of the app's TypeScript was linted at all.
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
  },
  {
    // Playwright hands fixtures to tests through a callback named `use`, which
    // the React plugin misreads as the React hook. Nothing in e2e/ renders.
    files: ["apps/web/e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/next-env.d.ts",
    "**/playwright-report/**",
    "**/test-results/**",
    ".sclaude/local/**",
  ]),
]);
