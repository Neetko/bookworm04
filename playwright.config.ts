import { defineConfig, devices } from "@playwright/test"
import { config as loadEnv } from "dotenv"

loadEnv({ path: ".env.local", quiet: true })

const remoteBaseURL = process.env.PLAYWRIGHT_BASE_URL?.trim()
const requireRemoteBaseURL = process.env.PLAYWRIGHT_REQUIRE_BASE_URL === "1"
const localOrigin = "http://localhost:3101"
const baseURL = remoteBaseURL || localOrigin

if (requireRemoteBaseURL && !remoteBaseURL) {
  throw new Error("Set PLAYWRIGHT_BASE_URL before running production smoke tests.")
}

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 45_000,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  // Local journeys run the production build of the TanStack Start app (the code that is
  // deployed), against local Supabase, with the local-only email/password sign-in enabled.
  webServer: remoteBaseURL
    ? undefined
    : {
        command: "pnpm --dir apps/start build && node apps/start/.output/server/index.mjs",
        url: `${localOrigin}/about`,
        reuseExistingServer: !process.env.CI,
        timeout: 240_000,
        env: {
          HOST: "localhost",
          PORT: "3101",
          PUBLIC_APP_ORIGIN: localOrigin,
          BOOKWORM_LOCAL_PASSWORD_AUTH: "1",
        },
      },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
})
