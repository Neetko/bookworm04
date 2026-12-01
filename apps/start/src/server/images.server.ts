const externalCoverHosts = new Set([
  "covers.openlibrary.org",
  "books.google.com",
  "books.googleusercontent.com",
])

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"])
// Bundled fixture covers used by the local seed (apps/start/public/demo-covers).
const bundledCoverPath = /^\/demo-covers\/[a-z0-9-]{1,80}\.webp$/

export function safePublicImageUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  if (bundledCoverPath.test(raw)) return raw

  try {
    const url = new URL(raw)
    if (url.username || url.password) return null

    const supabaseOrigin = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
    const storage = supabaseOrigin ? new URL(supabaseOrigin) : null
    // Local Supabase serves Storage over http on a loopback port; hosted Storage must be https.
    const localStorage = storage && loopbackHosts.has(storage.hostname)
    if (
      storage &&
      url.origin === storage.origin &&
      (url.protocol === "https:" || localStorage) &&
      url.pathname.startsWith("/storage/v1/object/public/")
    ) {
      return url.toString()
    }

    if (url.protocol !== "https:" || url.port) return null
    return externalCoverHosts.has(url.hostname) ? url.toString() : null
  } catch {
    return null
  }
}
