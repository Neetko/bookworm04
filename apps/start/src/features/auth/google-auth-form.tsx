import { useRouterState } from "@tanstack/react-router"
import ui from "../../components/bookworm-ui.module.css"
import styles from "./auth-form.module.css"

type Mode = "signin" | "signup"

export function GoogleAuthForm({ mode = "signin" }: { mode?: Mode }) {
  return <form action="/api/auth/google" method="post">
    <input type="hidden" name="mode" value={mode} />
    <button className={ui.button} type="submit">Continue with Google</button>
  </form>
}

// Rendered only when the server reports local password auth is enabled (local demo/tests).
export function LocalPasswordAuthForm({ mode = "signin" }: { mode?: Mode }) {
  const signup = mode === "signup"
  const here = useRouterState({ select: (state) => state.location.href })
  return <form className={styles.form} action="/api/auth/password" method="post">
    <input type="hidden" name="mode" value={mode} />
    <input type="hidden" name="next" value={here} />
    <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
    <label>Your Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={8} maxLength={200} /></label>
    <button className={ui.button} type="submit">{signup ? "Sign up" : "Sign in"}</button>
    <p className={styles.note}>Local demo sign-in. Hosted Bookworm uses Google.</p>
  </form>
}

export function AuthForm({ mode = "signin", localPassword }: { mode?: Mode; localPassword: boolean }) {
  return localPassword ? <LocalPasswordAuthForm mode={mode} /> : <GoogleAuthForm mode={mode} />
}
