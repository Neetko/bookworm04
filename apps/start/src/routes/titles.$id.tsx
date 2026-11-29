import { useState, type FormEvent } from "react"
import { createFileRoute, Link, useRouter } from "@tanstack/react-router"
import { BookOpen, ExternalLink, Headphones, ShoppingCart, Star } from "lucide-react"
import { getTitleDetail } from "../features/titles/catalog.functions"
import type { CatalogDetail } from "../features/titles/catalog"
import styles from "../features/titles/catalog.module.css"
import { BookCover } from "../components/book-cover"
import { TitleSocial } from "../features/titles/title-social"
import { DuplicateReportDialog } from "../features/titles/duplicate-report-dialog"
import { Dialog } from "../components/dialog"
import { ReadingProgressFields } from "../components/reading-progress-fields"
import ui from "../components/bookworm-ui.module.css"

export const Route = createFileRoute("/titles/$id")({
  loader: ({ params }) => getTitleDetail({ data: { id: params.id } }),
  head: ({ loaderData }) => ({ meta: [
    { title: loaderData ? `${loaderData.title} by ${loaderData.author} | Bookworm` : "Title | Bookworm" },
    { name: "description", content: loaderData?.description?.slice(0, 160) || "Explore a title on Bookworm." },
  ] }),
  component: TitleDetailPage,
})

async function updateReading(titleId: string, payload: unknown) {
  const response = await fetch(`/api/titles/${encodeURIComponent(titleId)}/reading`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  })
  const result = await response.json().catch(() => ({})) as { error?: string }
  if (!response.ok) throw new Error(result.error || "Could not update this title")
}

function ReadStatusButton({ title }: { title: CatalogDetail }) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState("")

  if (!title.viewer.signedIn) {
    return <Link to="/auth" className={`${styles.actionButton} ${styles.actionSecondary}`}>Sign in to mark as read</Link>
  }

  async function toggle() {
    setPending(true)
    setMessage("")
    try {
      await updateReading(title.id, { action: "set-read", isRead: !title.viewer.isRead })
      setMessage(title.viewer.isRead ? "Marked as unread." : "Marked as read.")
      await router.invalidate()
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not update this title")
    } finally {
      setPending(false)
    }
  }

  return <div className={styles.actionWithStatus}>
    <button
      type="button"
      className={`${styles.actionButton} ${title.viewer.isRead ? styles.actionComplete : styles.actionPrimary}`}
      disabled={pending}
      onClick={toggle}
    >
      <span aria-hidden="true">{title.viewer.isRead ? "✓" : "○"}</span>
      {pending ? "Saving…" : title.viewer.isRead ? "Read" : "Mark as read"}
    </button>
    {message ? <span className={styles.actionMessage} role="status">{message}</span> : null}
  </div>
}

function ProgressDialog({ title }: { title: CatalogDetail }) {
  const router = useRouter()
  const saved = title.viewer.progress
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"pages" | "audiobook">(saved?.mode ?? "pages")
  const [currentPage, setCurrentPage] = useState(saved?.currentPage ?? 0)
  const [totalPages, setTotalPages] = useState(saved?.totalPages ?? 300)
  const [minutesListened, setMinutesListened] = useState(saved?.minutesListened ?? 0)
  const [totalMinutes, setTotalMinutes] = useState(saved?.totalMinutes ?? 600)
  const [noteText, setNoteText] = useState(title.viewer.todayNote)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState("")
  const [message, setMessage] = useState("")

  if (!title.viewer.signedIn) {
    return <Link to="/auth" className={`${styles.actionButton} ${styles.actionSecondary}`}>Sign in to track</Link>
  }

  function showDialog() {
    setMode(saved?.mode ?? "pages")
    setCurrentPage(saved?.currentPage ?? 0)
    setTotalPages(saved?.totalPages ?? 300)
    setMinutesListened(saved?.minutesListened ?? 0)
    setTotalMinutes(saved?.totalMinutes ?? 600)
    setNoteText(title.viewer.todayNote)
    setError("")
    setMessage("")
    setOpen(true)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPending(true)
    setError("")
    try {
      const progress = mode === "pages"
        ? { mode, currentPage, totalPages }
        : { mode, minutesListened, totalMinutes }
      await updateReading(title.id, { action: "track-progress", progress, noteText })
      setOpen(false)
      setMessage("Progress saved.")
      await router.invalidate()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save progress")
    } finally {
      setPending(false)
    }
  }

  const invalid = mode === "pages"
    ? totalPages < 1 || currentPage < 0 || currentPage > totalPages
    : totalMinutes < 1 || minutesListened < 0 || minutesListened > totalMinutes

  return <div className={styles.actionWithStatus}>
    <button type="button" className={`${styles.actionButton} ${styles.actionSecondary}`} onClick={showDialog}>
      <span aria-hidden="true">◫</span>
      Track progress
    </button>
    {saved ? <span className={styles.progressSummary}>{saved.percent}% complete</span> : null}
    {message ? <span className={styles.actionMessage} role="status">{message}</span> : null}
    <Dialog open={open} onDismiss={() => setOpen(false)} title="Track progress" description={title.title} pending={pending}>
        <form onSubmit={submit} className={ui.form}>
          <ReadingProgressFields mode={mode} current={mode === "pages" ? currentPage : minutesListened} total={mode === "pages" ? totalPages : totalMinutes} onModeChange={setMode} onCurrentChange={mode === "pages" ? setCurrentPage : setMinutesListened} onTotalChange={mode === "pages" ? setTotalPages : setTotalMinutes} />
          <label>Diary note<textarea className={ui.field} value={noteText} rows={4} maxLength={10_000} onChange={(event) => setNoteText(event.target.value)} placeholder="Add a note about this reading session…" /></label>
          {error ? <p className={ui.error} role="alert">{error}</p> : null}
          <div className={ui.footer}>
            <button type="button" className={`${styles.actionButton} ${styles.actionSecondary}`} onClick={() => setOpen(false)} disabled={pending}>Cancel</button>
            <button type="submit" className={`${styles.actionButton} ${styles.actionPrimary}`} disabled={pending || invalid}>{pending ? "Saving…" : "Save progress"}</button>
          </div>
        </form>
    </Dialog>
  </div>
}

function TitleActions({ title }: { title: CatalogDetail }) {
  return <div className={styles.titleActions}>
    <div className={styles.readingActions}>
      <ProgressDialog title={title} />
      <DuplicateReportDialog key={title.id} title={title} signedIn={title.viewer.signedIn} />
    </div>
    <div className={styles.shopActions}>
      <span>Shop</span>
      <a className={`${styles.actionButton} ${styles.actionSecondary}`} href={title.shop.amazonUrl} target="_blank" rel="noopener noreferrer">
        <ShoppingCart size={15} aria-hidden="true" /> Amazon <ExternalLink size={12} aria-hidden="true" />
      </a>
      <a className={`${styles.actionButton} ${styles.actionSecondary}`} href={title.shop.audibleUrl} target="_blank" rel="noopener noreferrer">
        <Headphones size={15} aria-hidden="true" /> Audible <ExternalLink size={12} aria-hidden="true" />
      </a>
    </div>
  </div>
}

function TitleDetailPage() {
  const title = Route.useLoaderData()
  const average = title.reviews.length
    ? (title.reviews.reduce((sum, review) => sum + review.rating, 0) / title.reviews.length).toFixed(1)
    : null

  return (
    <div className={styles.page}>
      <main className={`${styles.main} ${styles.titleMain}`}>
        <div className={styles.detail}>
          <div className={styles.detailCover}>
            {title.coverUrl ? <BookCover src={title.coverUrl} alt={`Cover of ${title.title}`} width="192" height="288" sizes="192px" decoding="async" /> : <BookOpen size={64} aria-hidden="true" />}
          </div>
          <div className={styles.detailText}>
            <div className={styles.detailHeading}>
              <div><h1>{title.title}</h1><p className={styles.author}>by {title.author}</p></div>
              <div className={styles.readStatus}><ReadStatusButton title={title} /><p>Mark the title as read to leave a review and participate in the discussion.</p></div>
            </div>
            {title.genres.length ? <div className={styles.tags}>{title.genres.map((genre) => <span key={genre} data-genre={genre}>{genre}</span>)}</div> : null}
            <div className={styles.detailMeta}>
              <strong><Star size={20} aria-hidden="true" />{average ? `${average}/10` : "Unrated"}</strong>
              <span>({title.reviews.length} {title.reviews.length === 1 ? "review" : "reviews"})</span>
              {title.year ? <span>Published {title.year}</span> : null}
            </div>
            {title.description ? <p className={styles.description}>{title.description}</p> : null}
            <TitleActions title={title} />
          </div>
        </div>
        <TitleSocial title={title} />
        <Link to="/search-titles" search={{ q: "", title: "", author: "", genres: "", includeExternal: false }} className={styles.back}>← Back to catalog</Link>
      </main>
    </div>
  )
}
