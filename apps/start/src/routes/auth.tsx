import { createFileRoute, Link, redirect } from "@tanstack/react-router"
import { getAuthOptions, getAuthStatus } from "../features/auth/auth.functions"
import { AuthForm } from "../features/auth/google-auth-form"
import styles from "../features/auth/auth.module.css"

export const Route = createFileRoute("/auth")({
  validateSearch: (search): { mode?: "signup"; error?: string } => ({
    mode: search.mode === "signup" ? "signup" : undefined,
    error: typeof search.error === "string" ? search.error.slice(0, 60) : undefined,
  }),
  loader: async () => {
    const [status, options] = await Promise.all([getAuthStatus(), getAuthOptions()])
    if (status.signedIn) throw redirect({ to: status.onboarded ? "/" : "/onboarding" })
    return options
  },
  component: AuthPage,
})

const authErrors: Record<string, string> = {
  "profile-check": "We could not load your profile. Please try again.",
  password: "That email and password did not match an account.",
  "password-signup": "Could not create that account. Use a valid email and a password of at least 8 characters.",
  "password-confirm": "Check your email to confirm the account, then sign in.",
  default: "Sign-in did not complete. Please try again.",
}

function AuthPage() {
  const { mode, error } = Route.useSearch()
  const { localPassword } = Route.useLoaderData()
  const isSignup = mode === "signup"
  return <div className={styles.page}>
    <main className={styles.card}>
      <h1>{isSignup ? "Join Bookworm" : "Welcome back"}</h1>
      <p>{isSignup ? `Create an account${localPassword ? "" : " with Google"}, then choose your reader name and favorite genres.` : `Sign in${localPassword ? "" : " with Google"} to continue your reading journey.`}</p>
      {error ? <p className={styles.error} role="alert">{authErrors[error] ?? authErrors.default}</p> : null}
      <AuthForm mode={mode ?? "signin"} localPassword={localPassword} />
      <p className={styles.switch}>{isSignup ? "Already have an account?" : "New to Bookworm?"} <Link to="/auth" search={isSignup ? {} : { mode: "signup" }}>{isSignup ? "Sign in" : "Sign up"}</Link></p>
    </main>
  </div>
}
