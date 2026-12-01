import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import { requireOnboardedReader } from "../features/auth/require-reader"
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router"
import { BookOpen } from "lucide-react"
import { useState } from "react"
import { formatDate } from "../features/date-format"
import { progressMeasure } from "../features/diary/format"
import { diaryQuery } from "../features/diary/queries"
import { normalizeDiarySearch } from "../features/diary/validation"
import { RichTextEditor } from "../features/titles/rich-text-editor"
import styles from "../features/diary/diary.module.css"
import { BookCover } from "../components/book-cover"
import ui from "../components/bookworm-ui.module.css"

export const Route = createFileRoute("/diary_/$id")({
  beforeLoad: requireOnboardedReader,
  validateSearch: normalizeDiarySearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ params, context, deps }) => {
    const result = await context.queryClient.ensureQueryData(diaryQuery(deps))
    if (result.status === "unauthorized") throw redirect({ to: "/auth" })
    if (!result.allEntries.some((entry) => entry.id === params.id)) throw notFound()
    return result
  },
  head: () => ({ meta: [{ title: "Diary entry | Bookworm" }] }),
  component: DiaryDetailPage,
  notFoundComponent: () => <main className={`${styles.shell} ${styles.detailShell}`}><h1>Diary entry not found</h1><Link to="/diary" search={normalizeDiarySearch({})}>← Back to timeline</Link></main>,
})

function DiaryDetailPage() {
  const search = Route.useSearch()
  const { id } = Route.useParams()
  const { data } = useSuspenseQuery(diaryQuery(search))
  if (data.status !== "ok") return null
  const entry = data.allEntries.find((item) => item.id === id)
  if (!entry) return null
  const index = data.entries.findIndex((item) => item.id === id)
  const previous = index > 0 ? data.entries[index - 1] : null
  const next = index >= 0 && index < data.entries.length - 1 ? data.entries[index + 1] : null

  return <main className={`${styles.shell} ${styles.detailShell}`}>
    <div className={styles.backRow}>
      <Link to="/diary" search={search}>← Back to timeline</Link>
      <div className={styles.navLinks}>
        {previous && <Link to="/diary/$id" params={{ id: previous.id }} search={search}>← Previous</Link>}
        {next && <Link to="/diary/$id" params={{ id: next.id }} search={search}>Next →</Link>}
      </div>
    </div>
    <article className={styles.detail}>
      <div className={styles.detailGrid}>
        <div className={styles.detailCover}>
          {entry.coverUrl
            ? <BookCover src={entry.coverUrl} title={entry.title} alt={entry.title} width="140" height="187" sizes="140px" />
            : <span className={styles.coverFallback}><BookOpen size={32} aria-hidden="true" /></span>}
        </div>
        <div className={styles.detailInfo}>
          <div>
            <div className={styles.date}>{formatDate(entry.entryDate)}</div>
            <h1>{entry.title}</h1>
            <p className={styles.author}>{entry.author}</p>
            {entry.genres.length > 0 && <div className={styles.badges}>{entry.genres.map((genre) => <span key={genre} data-genre={genre}>{genre}</span>)}</div>}
          </div>
          <div className={styles.detailProgress}>
            <div className={styles.progressRow}><span>Progress</span><strong>{entry.progressPercent}%</strong></div>
            <progress className={styles.bar} max={100} value={entry.progressPercent} aria-label="Reading progress" />
            <p className={styles.measure}>{progressMeasure(entry)}</p>
          </div>
        </div>
      </div>
      <div className={styles.detailNote}>
        {entry.noteHtml
          ? <div className={styles.noteContent} dangerouslySetInnerHTML={{ __html: entry.noteHtml }} />
          : <p className={styles.muted}>No note for this entry.</p>}
        <DiaryEntryEditor key={entry.id} entryId={entry.id} initialHtml={entry.noteHtml ?? ""} />
      </div>
    </article>
  </main>
}

function DiaryEntryEditor({ entryId, initialHtml }: { entryId: string; initialHtml: string }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [noteHtml, setNoteHtml] = useState(initialHtml)
  const [noteText, setNoteText] = useState("")
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")

  async function save() {
    setSaving(true)
    setMessage("")
    try {
      const response = await fetch("/api/diary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryId, noteText, noteHtml }),
      })
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(body?.error ?? "Failed to update entry")
      await queryClient.invalidateQueries({ queryKey: ["diary"] })
      setOpen(false)
      setMessage("Entry updated.")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Failed to update entry")
    } finally {
      setSaving(false)
    }
  }

  return <>
    <button className={styles.editorToggle} type="button" onClick={() => { setOpen((value) => !value); setNoteHtml(initialHtml); setMessage("") }}>
      {open ? "Close editor" : "Edit entry"}
    </button>
    {open && <div className={styles.editor}>
      <span id="diary-note-label">Diary note</span>
      <RichTextEditor label="Diary note" value={noteHtml} placeholder="Write your diary note..." disabled={saving}
        onChange={(html, text) => { setNoteHtml(html); setNoteText(text) }} />
      <div className={ui.footer}>
        <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => setOpen(false)} disabled={saving}>Cancel</button>
        <button className={ui.button} type="button" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
      </div>
    </div>}
    {message && <p className={styles.muted} role="status">{message}</p>}
  </>
}
