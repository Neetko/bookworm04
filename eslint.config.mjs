import js from "@eslint/js"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"
import tseslint from "typescript-eslint"

export default tseslint.config(
  {
    ignores: [
      "**/.output/**",
      "**/.vercel/**",
      "**/.tanstack/**",
      "**/.nitro/**",
      "**/node_modules/**",
      "**/dist/**",
      "**/routeTree.gen.ts",
      "drizzle/**",
      "supabase/**",
      "test-results/**",
      "playwright-report/**",
      "scripts/**",
      "docs/archive/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,mjs}"],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ["apps/start/src/**/*.tsx"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
    },
  },
  {
    // Drizzle introspection output.
    files: ["db/schema.ts"],
    rules: { "@typescript-eslint/no-explicit-any": "off", "@typescript-eslint/no-unused-vars": "off" },
  },
)
