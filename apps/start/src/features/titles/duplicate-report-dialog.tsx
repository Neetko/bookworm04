import { Link } from "@tanstack/react-router"
import { useState, type FormEvent } from "react"
import { Dialog } from "../../components/dialog"
import ui from "../../components/bookworm-ui.module.css"
import styles from "./catalog.module.css"

type Candidate = { id: string; title: string; author: string }

export function DuplicateReportDialog({ title, signedIn }: { title: Candidate; signedIn: boolean }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState(title.title.slice(0, 100))
  const [candidates, setCandidates] = useState<Candidate[] | null>(null)
  const [selectedId, setSelectedId] = useState("")
  const [pending, setPending] = useState<"search" | "submit" | null>(null)
  const [error, setError] = useState("")
  const [feedback, setFeedback] = useState("")

  if (!signedIn) {
    return <Link to="/auth" className={`${styles.actionButton} ${styles.actionSecondary}`}>Sign in to report a duplicate</Link>
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !query.trim()) return
    setPending("search")
    setError("")
    setCandidates(null)
    setSelectedId("")
    try {
      const params = new URLSearchParams({ q: query.trim() })
      const response = await fetch(`/api/track-reading/suggestions?${params}`)
      if (!response.ok) throw new Error("Could not search the catalog")
      const { results }: { results: Candidate[] } = await response.json()
      setCandidates(results.filter((candidate) => candidate.id !== title.id))
    } catch {
      setError("Could not search the catalog. Try again.")
    } finally {
      setPending(null)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || !selectedId) return
    setPending("submit")
    setError("")
    try {
      const response = await fetch(`/api/titles/${encodeURIComponent(title.id)}/duplicate-report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duplicateTitleId: selectedId }),
      })
      const result: { error?: string; submitted?: boolean } = await response.json()
      if (!response.ok) {
        setError(result.error ?? "Could not submit the report. Try again.")
        return
      }
      setFeedback(result.submitted ? "Duplicate reported to moderators." : "These titles have already been reported.")
      setOpen(false)
    } catch {
      setError("Could not submit the report. Try again.")
    } finally {
      setPending(null)
    }
  }

  return <div className={styles.actionWithStatus}>
    <button type="button" className={`${styles.actionButton} ${styles.actionSecondary}`} onClick={() => {
      setError("")
      setOpen(true)
    }}>Report a duplicate</button>
    <span className={styles.actionMessage} role="status">{feedback}</span>
    <Dialog open={open} onDismiss={() => setOpen(false)} title="Report a duplicate" description={`Choose another Bookworm entry for ${title.title} by ${title.author}.`} pending={Boolean(pending)}>
      <form className={styles.progressForm} onSubmit={search}>
        <label className={styles.reportQuery}>
          Title or author
          <input className={ui.field} autoFocus type="search" value={query} maxLength={100} required disabled={Boolean(pending)} onChange={(event) => {
            setQuery(event.target.value)
            setCandidates(null)
            setSelectedId("")
            setError("")
          }} />
        </label>
        <div className={ui.footer}>
          <button type="submit" className={`${styles.actionButton} ${styles.actionSecondary}`} disabled={Boolean(pending) || !query.trim()}>{pending === "search" ? "Searching…" : "Search catalog"}</button>
        </div>
      </form>
      {candidates?.length ? <form className={styles.progressForm} onSubmit={submit}>
        <fieldset className={styles.reportCandidates} disabled={Boolean(pending)}>
          <legend>Catalog matches</legend>
          {candidates.map((candidate) => <div key={candidate.id}>
            <label><input type="radio" name="duplicateTitle" value={candidate.id} checked={candidate.id === selectedId} onChange={() => setSelectedId(candidate.id)} />{candidate.title} by {candidate.author}</label>
            <Link to="/titles/$id" params={{ id: candidate.id }} target="_blank" rel="noopener" aria-label={`Open ${candidate.title} in a new tab`}>Open title</Link>
          </div>)}
        </fieldset>
        <div className={ui.footer}>
          <button type="submit" className={`${styles.actionButton} ${styles.actionPrimary}`} disabled={Boolean(pending) || !selectedId}>{pending === "submit" ? "Sending…" : "Send to moderators"}</button>
        </div>
      </form> : candidates && <p role="status">No other titles found. Try a different title or author.</p>}
      {error && <p className={ui.error} role="alert">{error}</p>}
    </Dialog>
  </div>
}
