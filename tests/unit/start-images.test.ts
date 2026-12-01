import { afterEach, describe, expect, it, vi } from "vitest"
import { safePublicImageUrl } from "../../apps/start/src/server/images.server"

describe("safePublicImageUrl", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("accepts bundled demo covers and allowlisted https cover hosts", () => {
    expect(safePublicImageUrl("/demo-covers/frankenstein.webp")).toBe("/demo-covers/frankenstein.webp")
    expect(safePublicImageUrl("https://covers.openlibrary.org/b/id/1-M.jpg")).toBe("https://covers.openlibrary.org/b/id/1-M.jpg")
  })

  it("rejects other relative paths, schemes, hosts, ports, and credentials", () => {
    for (const raw of [
      "/demo-covers/../secret.webp",
      "/api/messages",
      "//evil.example/x.webp",
      "javascript:alert(1)",
      "data:image/svg+xml,<svg onload=alert(1)>",
      "http://covers.openlibrary.org/b/id/1-M.jpg",
      "https://evil.example/cover.jpg",
      "https://covers.openlibrary.org:8443/b/id/1-M.jpg",
      "https://user:pass@covers.openlibrary.org/b/id/1-M.jpg",
    ]) expect(safePublicImageUrl(raw), raw).toBeNull()
  })

  it("allows http Storage only when Supabase itself is a local loopback instance", () => {
    vi.stubEnv("SUPABASE_URL", "http://127.0.0.1:55321")
    const local = "http://127.0.0.1:55321/storage/v1/object/public/user-avatars/a.webp"
    expect(safePublicImageUrl(local)).toBe(local)
    expect(safePublicImageUrl("http://127.0.0.1:9999/storage/v1/object/public/user-avatars/a.webp")).toBeNull()

    vi.stubEnv("SUPABASE_URL", "https://abcdefgh.supabase.co")
    expect(safePublicImageUrl("http://abcdefgh.supabase.co/storage/v1/object/public/user-avatars/a.webp")).toBeNull()
    expect(safePublicImageUrl("https://abcdefgh.supabase.co/storage/v1/object/public/user-avatars/a.webp")).not.toBeNull()
    expect(safePublicImageUrl("https://abcdefgh.supabase.co/rest/v1/user_profiles")).toBeNull()
  })
})
