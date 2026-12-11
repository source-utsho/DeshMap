import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Server-only helpers that import from the installed app folder.
    "deploy/**",
    // Playwright's output: a running e2e suite writes traces here while lint runs.
    "test-results/**",
    "playwright-report/**",
    // Agent worktrees (git-ignored): other checkouts of this repo, with their own .next builds.
    ".claude/**",
  ]),
]);

export default eslintConfig;
