import { createFileRoute, Link, redirect, useRouter } from "@tanstack/react-router"
import { requireOnboardedReader } from "../features/auth/require-reader"
import { useState } from "react"
import { Dialog } from "../components/dialog"
import ui from "../components/bookworm-ui.module.css"
import { StaffMfa } from "../features/staff/staff-mfa"
import { getSuggestionAdmin } from "../features/staff/staff.functions"
import { GENRES, type Genre } from "../features/titles/catalog"
import { GenreOptions } from "../features/titles/genre-options"
import styles from "../features/staff/staff.module.css"

export const Route = createFileRoute("/admin/suggestions")({
  beforeLoad: requireOnboardedReader,
  loader: async () => {
    const data = await getSuggestionAdmin()
    if (data.status === "unauthorized") throw redirect({ to: "/auth" })
    return data
  },
  head: () => ({ meta: [{ title: "Review suggestions | Bookworm" }] }),
  component: SuggestionsPage,
})

type SuggestionQueue = Extract<Awaited<ReturnType<typeof getSuggestionAdmin>>, { status: "ok" }>
type Suggestion = SuggestionQueue["suggestions"][number]
type DuplicateReport = NonNullable<SuggestionQueue["duplicateReports"]>[number]

function SuggestionCard({ item, onDone }: { item: Suggestion; onDone: () => Promise<void> }) {
  const initial = (item.finalGenres.length ? item.finalGenres : item.suggestedGenres.length ? item.suggestedGenres : item.algorithmGenres).filter((genre): genre is Genre => (GENRES as readonly string[]).includes(genre))
  const [genres, setGenres] = useState<Genre[]>(initial)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")
  async function review(action: "approve" | "dismiss") {
    setBusy(true); setFeedback("")
    try {
      const response = await fetch("/api/staff/suggestions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ suggestionId: item.id, action, genres }) })
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(body?.error ?? "Could not review suggestion")
      setOpen(false)
      await onDone()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not review suggestion")
    } finally {
      setBusy(false)
    }
  }
  return <article className={styles.card}>
    <h3>{item.title ?? "Untitled"}</h3><p className={styles.muted}>By {item.author ?? "Unknown author"} · suggested by {item.suggestedBy ?? "Unknown"}</p>
    <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => { setFeedback(""); setGenres(initial); setOpen(true) }}>Review suggestion</button>
    <Dialog open={open} onDismiss={() => setOpen(false)} title="Review title suggestion" description={`${item.title ?? "Untitled"} — ${item.author ?? "Unknown author"}`} pending={busy} wide>
      <Link to="/titles/$id" params={{ id: item.titleId }} target="_blank" rel="noopener">Open title</Link>
      <p className={styles.muted}>Submitted: {item.suggestedGenres.join(", ") || "none"} · Auto-suggested: {item.algorithmGenres.join(", ") || "no clear match"}</p>
      <GenreOptions name="genres" legend="Approved genres" selected={genres} disabled={busy} onToggle={(genre) => setGenres((current) => current.includes(genre) ? current.filter((value) => value !== genre) : [...current, genre])} />
      {feedback && <p className={ui.error} role="alert">{feedback}</p>}
      <div className={ui.footer}>
        <button type="button" className={`${ui.button} ${ui.outline}`} disabled={busy} onClick={() => void review("dismiss")}>Dismiss</button>
        <button type="button" className={ui.button} disabled={busy || !genres.length} onClick={() => void review("approve")}>Approve</button>
      </div>
    </Dialog>
  </article>
}

function DuplicateReportCard({ report, onDone }: { report: DuplicateReport; onDone: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")

  async function review(action: "confirm" | "dismiss") {
    setBusy(true)
    setFeedback("")
    try {
      const response = await fetch("/api/staff/title-duplicate-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reportId: report.id, action }),
      })
      if (!response.ok) {
        const result: { error?: string } = await response.json()
        setFeedback(result.error ?? "Could not review the duplicate report")
        return
      }
      setOpen(false)
      await onDone()
    } catch {
      setFeedback("Could not review the duplicate report. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return <article className={styles.card}>
    <h3>Possible duplicate</h3>
    <ul>
      {[report.title, report.duplicate].map((title) => <li key={title.id}>
        <Link to="/titles/$id" params={{ id: title.id }}>{title.title}</Link> by {title.author}
      </li>)}
    </ul>
    <p className={styles.muted}>Reported by {report.reporter?.username ?? "Unknown reader"}</p>
    <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => { setFeedback(""); setOpen(true) }}>Review report</button>
    <Dialog open={open} onDismiss={() => setOpen(false)} title="Review duplicate report" description="Compare the two catalog entries before recording your decision." pending={busy}>
      <ul className={styles.reportTitles}>{[report.title, report.duplicate].map((title) => <li key={title.id}>
        <Link to="/titles/$id" params={{ id: title.id }} target="_blank" rel="noopener">{title.title}</Link> by {title.author}
      </li>)}</ul>
      {feedback && <p className={ui.error} role="alert">{feedback}</p>}
      <div className={ui.footer}>
        <button type="button" className={`${ui.button} ${ui.outline}`} disabled={busy} onClick={() => void review("dismiss")}>Dismiss</button>
        <button type="button" className={ui.button} disabled={busy} onClick={() => void review("confirm")}>Confirm report</button>
      </div>
    </Dialog>
  </article>
}

function SuggestionsPage() {
  const data = Route.useLoaderData()
  const router = useRouter()
  if (data.status === "mfa") return <Shell><StaffMfa /></Shell>
  if (data.status === "forbidden") return <Shell><p className={styles.error}>Moderator or administrator access required.</p></Shell>
  if (data.status !== "ok") return <Shell><p className={styles.error}>Suggestion review is unavailable.</p></Shell>
  const { duplicateReports } = data
  return <Shell>
    <h1 className={styles.title}>Suggestions</h1>
    <section aria-labelledby="duplicate-report-queue">
      <h2 id="duplicate-report-queue">Duplicate title reports</h2>
      {duplicateReports ? (
        duplicateReports.length ? duplicateReports.map((report) => (
          <DuplicateReportCard key={report.id} report={report} onDone={() => router.invalidate()} />
        )) : <p>No pending duplicate reports.</p>
      ) : <p>Duplicate reports are unavailable.</p>}
    </section>
    <section aria-labelledby="title-metadata-queue">
      <h2 id="title-metadata-queue">Title metadata suggestions</h2>
      {data.suggestions.length ? data.suggestions.map((item) => <SuggestionCard key={item.id} item={item} onDone={() => router.invalidate()} />) : <p>No pending title metadata suggestions.</p>}
    </section>
  </Shell>
}

function Shell({ children }: { children: React.ReactNode }) { return <div className={styles.page}><main className={styles.main}>{children}</main></div> }
