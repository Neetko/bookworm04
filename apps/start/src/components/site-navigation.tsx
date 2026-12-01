import { Link, useRouterState } from "@tanstack/react-router"
import { Bell, BookOpen, LogOut, Mail, Menu, User } from "lucide-react"
import { useEffect, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react"
import { NOTIFICATION_COUNTS_CHANGED_EVENT } from "../features/notifications/events"
import { normalizeCatalogSearch } from "../features/titles/catalog"
import { AuthForm } from "../features/auth/google-auth-form"
import { Dialog } from "./dialog"
import ui from "./bookworm-ui.module.css"
import type { NavigationViewer } from "./site-navigation.functions"
import { ThemeToggle } from "./theme-toggle"
import styles from "./site-navigation.module.css"

type Counts = { notifications: number; messages: number; total: number }
const emptyCounts: Counts = { notifications: 0, messages: 0, total: 0 }
const titlesSearch = normalizeCatalogSearch({})

function closeOnBlur(event: FocusEvent<HTMLDetailsElement>) {
  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false
}

function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return
  event.currentTarget.open = false
  event.currentTarget.querySelector("summary")?.focus()
}

function AccountMenu({ viewer, location }: { viewer: NavigationViewer; location: string }) {
  const [counts, setCounts] = useState(emptyCounts)
  useEffect(() => {
    let controller: AbortController | undefined

    async function refresh() {
      controller?.abort()
      const request = new AbortController()
      controller = request
      try {
        const response = await fetch("/api/notifications/counts", {
          cache: "no-store",
          signal: request.signal,
        })
        if (response.ok) {
          const next: Counts = await response.json()
          if (!request.signal.aborted) setCounts(next)
        } else if (response.status === 401 && !request.signal.aborted) {
          setCounts(emptyCounts)
        }
      } catch {
        // Keep the last known count during network interruptions.
      }
    }

    function refreshIfVisible() {
      if (document.visibilityState === "visible") void refresh()
    }

    void refresh()
    const interval = window.setInterval(refreshIfVisible, 30_000)
    window.addEventListener("focus", refresh)
    window.addEventListener(NOTIFICATION_COUNTS_CHANGED_EVENT, refresh)
    document.addEventListener("visibilitychange", refreshIfVisible)
    return () => {
      controller?.abort()
      window.clearInterval(interval)
      window.removeEventListener("focus", refresh)
      window.removeEventListener(NOTIFICATION_COUNTS_CHANGED_EVENT, refresh)
      document.removeEventListener("visibilitychange", refreshIfVisible)
    }
  }, [])

  return (
    <details className={styles.disclosure} name="site-navigation" key={location} onBlur={closeOnBlur} onKeyDown={closeOnEscape}>
      <summary aria-label={counts.total > 0 ? `${viewer.name}, ${counts.total} unread` : viewer.name}>
        <span className={styles.avatar} aria-hidden="true">
          {viewer.avatarUrl ? <img src={viewer.avatarUrl} width="28" height="28" alt="" /> : viewer.name.slice(0, 2).toUpperCase()}
          {counts.total > 0 && <span className={styles.badge}>{counts.total}</span>}
        </span>
        <span className={styles.name}>{viewer.name}</span>
      </summary>
      <div className={styles.dropdown}>
        <Link to="/profile"><User size={16} aria-hidden="true" />View Profile</Link>
        <Link to="/notifications">
          <Bell size={16} aria-hidden="true" />Notifications
          {counts.notifications > 0 && <span className={styles.count}>{counts.notifications}</span>}
        </Link>
        <Link to="/messages" search={{ folder: "inbox", page: 1 }}>
          <Mail size={16} aria-hidden="true" />Messages
          {counts.messages > 0 && <span className={styles.count}>{counts.messages}</span>}
        </Link>
        {viewer.role !== "user" && <Link to="/admin/suggestions">Review suggestions</Link>}
        {viewer.role === "admin" && <Link to="/admin/moderators" search={{ q: "" }}>Manage moderators</Link>}
        <form action="/api/auth/logout" method="post">
          <button type="submit"><LogOut size={16} aria-hidden="true" />Log out</button>
        </form>
      </div>
    </details>
  )
}

export function SiteNavigation({ viewer, localPassword = false }: { viewer: NavigationViewer | null; localPassword?: boolean }) {
  const { pathname, href } = useRouterState({ select: (state) => state.resolvedLocation ?? state.location })
  const [authMode, setAuthMode] = useState<"signin" | "signup" | null>(null)

  function showAuth(event: MouseEvent<HTMLAnchorElement>, mode: "signin" | "signup") {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    const menu = event.currentTarget.closest("details")
    if (menu) {
      menu.open = false
      menu.querySelector("summary")?.focus()
    }
    setAuthMode(mode)
  }

  const links = <>
    <Link to="/" activeOptions={{ exact: true }}>Home</Link>
    <Link to="/search-titles" search={titlesSearch}>Search Titles</Link>
    <Link to="/community" search={{ q: "", t: "", genres: "" }}>Community</Link>
    {viewer?.onboarded && <Link to="/diary" search={{ filterBy: "none", genres: "", author: "", title: "" }}>Diary</Link>}
  </>

  return <>
    <a href="#main-content" className={styles.skip}>Skip to main content</a>
    <header className={styles.header}>
      <nav className={styles.nav} aria-label="Primary navigation">
        <Link className={styles.brand} to="/" aria-label="Bookworm home" activeOptions={{ exact: true }}>
          <BookOpen size={32} aria-hidden="true" />
          <span>BOOKWORM</span>
        </Link>
        <div className={styles.actions}>
          <ThemeToggle />
          <div className={styles.links}>{links}</div>
          {viewer
            ? <AccountMenu key={viewer.profileId ?? "new-account"} viewer={viewer} location={href} />
            : pathname !== "/auth" && <div className={styles.guestActions}>
              <Link className={`${ui.button} ${ui.outline}`} to="/auth" search={{}} onClick={(event) => showAuth(event, "signin")}>Sign in</Link>
              <Link className={ui.button} to="/auth" search={{ mode: "signup" }} onClick={(event) => showAuth(event, "signup")}>Sign up</Link>
            </div>}
          <details className={`${styles.disclosure} ${styles.mobile}`} name="site-navigation" key={href} onBlur={closeOnBlur} onKeyDown={closeOnEscape}>
            <summary aria-label="Open navigation menu"><Menu size={20} aria-hidden="true" /></summary>
            <div className={styles.dropdown}>
              {links}
              {!viewer && pathname !== "/auth" && <div className={styles.mobileAuth}>
                <Link to="/auth" search={{}} onClick={(event) => showAuth(event, "signin")}>Sign in</Link>
                <Link to="/auth" search={{ mode: "signup" }} onClick={(event) => showAuth(event, "signup")}>Sign up</Link>
              </div>}
            </div>
          </details>
        </div>
      </nav>
    </header>
    <Dialog open={Boolean(authMode)} onDismiss={() => setAuthMode(null)} title={authMode === "signup" ? "Join Bookworm" : "Sign in to Bookworm"} description={localPassword ? (authMode === "signup" ? "Create a local demo account." : "Use your local demo account.") : authMode === "signup" ? "Create your account with Google." : "Continue with your Google account."}>
      <AuthForm mode={authMode ?? "signin"} localPassword={localPassword} />
      <p className={styles.authSwitch}>{authMode === "signup" ? "Already have an account?" : "New to Bookworm?"}{" "}<button type="button" onClick={() => setAuthMode(authMode === "signup" ? "signin" : "signup")}>{authMode === "signup" ? "Sign in" : "Sign up"}</button></p>
    </Dialog>
  </>
}

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <span>Bookworm</span>
      <nav aria-label="Footer navigation"><Link to="/about">About</Link></nav>
    </footer>
  )
}
