import { Link } from "@tanstack/react-router"
import { useEffect, useRef, useState, type FormEvent } from "react"
import { Dialog } from "../../components/dialog"
import ui from "../../components/bookworm-ui.module.css"
import { isGenre, type Genre } from "./catalog"
import type { ExternalCatalogTitle } from "./external.server"
import { GenreOptions } from "./genre-options"
import styles from "./external-catalog.module.css"

type Candidate = { id: string; title: string; author: string }
type Review = { status: "loading" | "error" } | { status: "ready"; candidates: Candidate[] }
type Suggested = { status: "loading" | "none" } | { status: "ready"; genres: Genre[] }

export function IngestDialog({ title }: { title: ExternalCatalogTitle }) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<1 | 2>(1)
  const [genres, setGenres] = useState<Genre[]>([])
  const [review, setReview] = useState<Review>({ status: "loading" })
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const [suggested, setSuggested] = useState<Suggested>({ status: "loading" })
  // Suggestions only pre-tick the boxes; once the user changes a genre, their choice stands.
  const touched = useRef(false)

  useEffect(() => {
    if (!open) return
    const controller = new AbortController()
    void fetch(`/api/titles/external?${new URLSearchParams({ volumeId: title.volumeId })}`, { signal: controller.signal }).then(async (response) => {
      const body = response.ok ? await response.json() as { genres?: unknown } : null
      const genres = Array.isArray(body?.genres) ? body.genres.filter(isGenre) : []
      if (controller.signal.aborted) return
      setSuggested(genres.length ? { status: "ready", genres } : { status: "none" })
      if (genres.length && !touched.current) setGenres(genres)
    }).catch(() => {
      if (!controller.signal.aborted) setSuggested({ status: "none" })
    })
    return () => controller.abort()
  }, [open, title.volumeId])

  useEffect(() => {
    if (!open || step !== 2) return
    const controller = new AbortController()
    const search = new URLSearchParams({ title: title.title.slice(0, 100) })
    void fetch(`/api/track-reading/suggestions?${search}`, { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error("Catalog search failed")
      const { results }: { results: Candidate[] } = await response.json()
      if (!controller.signal.aborted) setReview({ status: "ready", candidates: results })
    }).catch(() => {
      if (!controller.signal.aborted) setReview({ status: "error" })
    })
    return () => controller.abort()
  }, [open, step, title.title, attempt])

  function show() {
    setStep(1)
    setGenres([])
    setSuggested({ status: "loading" })
    touched.current = false
    setError("")
    setOpen(true)
  }

  function toggleGenre(genre: Genre) {
    touched.current = true
    setGenres((current) => current.includes(genre) ? current.filter((value) => value !== genre) : [...current, genre])
  }

  function next(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!genres.length) return
    setReview({ status: "loading" })
    setError("")
    setStep(2)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !genres.length || review.status !== "ready") return
    setBusy(true)
    setError("")
    try {
      const response = await fetch("/api/titles/external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ volumeId: title.volumeId, genres }),
      })
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) {
        setError(body?.error ?? "Could not submit this title.")
        return
      }
      setSubmitted(true)
      setOpen(false)
    } catch {
      setError("Could not submit this title. Try again.")
    } finally {
      setBusy(false)
    }
  }

  return <>
    <button type="button" className={`${ui.button} ${ui.outline}`} disabled={submitted} onClick={show}>Ingest</button>
    <span role="status" className={styles.feedback}>{submitted ? "Submitted for staff review." : ""}</span>
    <Dialog open={open} onDismiss={() => setOpen(false)} title="Ingest title" description={`${title.title} — ${title.author}`} pending={busy}>
      <ol className={styles.steps} aria-label="Ingest steps">
        <li aria-current={step === 1 ? "step" : undefined}><span>Step 1</span><strong>Select genres</strong></li>
        <li aria-current={step === 2 ? "step" : undefined}><span>Step 2</span><strong>Review duplicates</strong></li>
      </ol>
      {step === 1 ? <form className={ui.form} onSubmit={next}>
        <p className={styles.note}>Choose at least one genre for this title.</p>
        <p className={styles.note} role="status">{suggested.status === "loading" ? "Looking up suggested genres…" : suggested.status === "ready" ? `Suggested from Google Books and Open Library: ${suggested.genres.join(", ")}. Adjust if needed.` : ""}</p>
        <GenreOptions name="genres" legend="Choose genres" selected={genres} onToggle={toggleGenre} />
        <div className={ui.footer}>
          <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => setOpen(false)}>Cancel</button>
          <button className={ui.button} type="submit" disabled={!genres.length}>Continue to duplicate review</button>
        </div>
      </form> : <form className={ui.form} onSubmit={submit}>
        <div className={styles.reviewPanel}><strong>Selected genres</strong><p>{genres.join(", ")}</p></div>
        {review.status === "loading" && <p className={styles.note} role="status">Checking the Bookworm catalog for duplicates…</p>}
        {review.status === "error" && <div className={ui.error} role="alert">
          <p>Could not check for duplicates.</p>
          <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => { setReview({ status: "loading" }); setAttempt((value) => value + 1) }}>Retry duplicate review</button>
        </div>}
        {review.status === "ready" && <div className={styles.reviewPanel}>
          <strong>{review.candidates.length ? "Possible duplicates" : "No matching Bookworm titles found"}</strong>
          {review.candidates.length > 0 && <ul>{review.candidates.map((candidate) => <li key={candidate.id}><Link to="/titles/$id" params={{ id: candidate.id }} target="_blank" rel="noopener">{candidate.title}</Link> by {candidate.author}</li>)}</ul>}
        </div>}
        {error && <p className={ui.error} role="alert">{error}</p>}
        <div className={ui.footer}>
          <button className={`${ui.button} ${ui.outline}`} type="button" disabled={busy} onClick={() => setStep(1)}>Back</button>
          <button className={ui.button} type="submit" disabled={busy || review.status !== "ready"}>{busy ? "Ingesting…" : "Ingest"}</button>
        </div>
      </form>}
    </Dialog>
  </>
}
