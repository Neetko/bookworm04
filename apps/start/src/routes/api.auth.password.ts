import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { sameOriginPath } from "../server/auth-url.server"
import { localPasswordAuthEnabled } from "../server/local-auth.server"
import { createRequestSupabaseClient } from "../server/supabase.server"

const MAX_BODY_BYTES = 4_096
const MIN_PASSWORD_LENGTH = 8
// Only a plain same-origin path may be used as the post-sign-in destination.
function safeReturnPath(raw: string | null | undefined) {
  if (!raw || raw.length > 500 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\s]/.test(raw)) return "/"
  if (raw === "/auth" || raw.startsWith("/auth?") || raw.startsWith("/auth/") || raw.startsWith("/api/")) return "/"
  return raw
}

const emailPattern = /^[^\s@]{1,64}@[^\s@]{1,189}\.[^\s@]{1,63}$/

async function readForm(request: Request) {
  const type = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase()
  if (type !== "application/x-www-form-urlencoded") return null
  const length = Number(request.headers.get("content-length"))
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) return null
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) return null
  return new URLSearchParams(text)
}

// Local-demo email/password sign-in and sign-up. Hosted deployments return 404.
export const Route = createFileRoute("/api/auth/password")({
  server: {
    handlers: { ANY: methodNotAllowed,
      POST: async ({ request }) => {
        if (!localPasswordAuthEnabled()) return new Response("Not found", { status: 404 })
        const form = await readForm(request)
        const mode = form?.get("mode") === "signup" ? "signup" : "signin"
        const back = (error: string) => Response.redirect(sameOriginPath(`/auth?${mode === "signup" ? "mode=signup&" : ""}error=${error}`), 303)
        const email = form?.get("email")?.trim().toLowerCase() ?? ""
        const password = form?.get("password") ?? ""
        if (!emailPattern.test(email) || password.length < MIN_PASSWORD_LENGTH || password.length > 200) {
          return back(mode === "signup" ? "password-signup" : "password")
        }

        const supabase = createRequestSupabaseClient()
        if (mode === "signup") {
          const { data, error } = await supabase.auth.signUp({ email, password })
          if (error) return back("password-signup")
          if (!data.session) return back("password-confirm")
          return Response.redirect(sameOriginPath("/onboarding"), 303)
        }

        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error || !data.user) return back("password")
        const { data: profile } = await supabase.from("user_profiles")
          .select("onboarding_completed_at").eq("auth_user_id", data.user.id).maybeSingle()
        return Response.redirect(sameOriginPath(profile?.onboarding_completed_at ? safeReturnPath(form?.get("next")) : "/onboarding"), 303)
      },
    },
  },
})
