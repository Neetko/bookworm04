import ui from "../../components/bookworm-ui.module.css"

export function GoogleAuthForm({ mode = "signin" }: { mode?: "signin" | "signup" }) {
  return <form action="/api/auth/google" method="post">
    <input type="hidden" name="mode" value={mode} />
    <button className={ui.button} type="submit">Continue with Google</button>
  </form>
}
