import { afterEach, describe, expect, it, vi } from "vitest"
import { localPasswordAuthEnabled } from "../../apps/start/src/server/local-auth.server"

const local = {
  BOOKWORM_LOCAL_PASSWORD_AUTH: "1",
  PUBLIC_APP_ORIGIN: "http://localhost:3101",
  SUPABASE_URL: "http://127.0.0.1:55321",
  NODE_ENV: "production",
  VERCEL: "",
}

function withEnv(env: Record<string, string>) {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
}

describe("local password auth gate", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("is enabled only for an explicit local demo", () => {
    withEnv(local)
    expect(localPasswordAuthEnabled()).toBe(true)
  })

  it("is off unless explicitly requested", () => {
    withEnv({ ...local, BOOKWORM_LOCAL_PASSWORD_AUTH: "" })
    expect(localPasswordAuthEnabled()).toBe(false)
    withEnv({ ...local, BOOKWORM_LOCAL_PASSWORD_AUTH: "true" })
    expect(localPasswordAuthEnabled()).toBe(false)
  })

  it("cannot be enabled on a hosted origin, hosted Supabase, or Vercel", () => {
    withEnv({ ...local, PUBLIC_APP_ORIGIN: "https://bookworm04.vercel.app" })
    expect(localPasswordAuthEnabled()).toBe(false)
    withEnv({ ...local, SUPABASE_URL: "https://abcdefgh.supabase.co" })
    expect(localPasswordAuthEnabled()).toBe(false)
    withEnv({ ...local, VERCEL: "1" })
    expect(localPasswordAuthEnabled()).toBe(false)
  })

  it("fails closed when the production origin is missing", () => {
    withEnv({ ...local, PUBLIC_APP_ORIGIN: "" })
    expect(localPasswordAuthEnabled()).toBe(false)
  })
})
