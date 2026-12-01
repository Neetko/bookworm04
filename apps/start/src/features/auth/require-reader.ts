import { redirect } from "@tanstack/react-router"
import { getAuthStatus } from "./auth.functions"

// Route guard for reader-private pages: signed in, and first-run setup finished.
// Server handlers still authorize every read and write; this only routes the page.
export async function requireOnboardedReader() {
  const status = await getAuthStatus()
  if (!status.signedIn) throw redirect({ to: "/auth" })
  if (!status.onboarded) throw redirect({ to: "/onboarding" })
}
