import { appOrigin } from "./auth-url.server"

const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * Email/password sign-in exists only for the local reviewer demo and browser tests.
 * It is enabled only when all of these hold, so a hosted deployment cannot turn it on
 * by setting one variable:
 *   - BOOKWORM_LOCAL_PASSWORD_AUTH=1;
 *   - not running on Vercel;
 *   - the public app origin is a loopback address;
 *   - the Supabase project is a loopback (local CLI) instance.
 * Hosted Supabase also has email sign-in disabled, which is a fourth, independent barrier.
 */
export function localPasswordAuthEnabled(): boolean {
  if (process.env.BOOKWORM_LOCAL_PASSWORD_AUTH !== "1" || process.env.VERCEL) return false
  try {
    const app = new URL(appOrigin())
    const supabase = new URL((process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim())
    return loopbackHosts.has(app.hostname) && loopbackHosts.has(supabase.hostname)
  } catch {
    return false
  }
}
