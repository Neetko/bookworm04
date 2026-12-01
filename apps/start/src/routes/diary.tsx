import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query"
import { requireOnboardedReader } from "../features/auth/require-reader"
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router"
import { BookOpen, ChevronsUpDown, Plus } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { formatDate } from "../features/date-format"
import { diaryQuery } from "../features/diary/queries"
import type { DiaryEntry, loadDiary } from "../features/diary/diary.server"
import { progressMeasure } from "../features/diary/format"
import { normalizeDiarySearch, type DiaryFilter, type DiarySearch } from "../features/diary/validation"
import { normalizeGenres, type Genre } from "../features/titles/catalog"
import { GenreDots, GenreOptions } from "../features/titles/genre-options"
import { RichTextEditor } from "../features/titles/rich-text-editor"
import styles from "../features/diary/diary.module.css"
import { BookCover } from "../components/book-cover"
import { Dialog } from "../components/dialog"
import { ReadingProgressFields } from "../components/reading-progress-fields"
import ui from "../components/bookworm-ui.module.css"

export const Route = createFileRoute("/diary")({
  beforeLoad: requireOnboardedReader,
  validateSearch: normalizeDiarySearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    const result = await context.queryClient.ensureQueryData(diaryQuery(deps))
    if (result.status === "unauthorized") throw redirect({ to: "/auth" })
    return result
  },
  head: () => ({ meta: [{ title: "Reading Diary | Bookworm" }] }),
  component: DiaryPage,
  errorComponent: () => <main className={styles.shell}><h1>Reading Diary</h1><p>Your diary could not be loaded.</p></main>,
})

type DiaryData = Extract<Awaited<ReturnType<typeof loadDiary>>, { status: "ok" }>
type TitleOption = DiaryData["titleOptions"][number]
type ListType = "to-read" | "current-reading"

const progressBand = (percent: number) => percent < 30 ? "low" : percent < 60 ? "mid" : "high"
const today = () => new Date().toISOString().slice(0, 10)

function DiaryPage() {
  const search = Route.useSearch()
  const { data } = useSuspenseQuery(diaryQuery(search))
  const [composing, setComposing] = useState(false)
  const [feedback, setFeedback] = useState("")
  if (data.status !== "ok") return null

  const grouped = new Map<string, DiaryEntry[]>()
  for (const entry of data.entries) grouped.set(entry.entryDate, [...grouped.get(entry.entryDate) ?? [], entry])

  return <main className={styles.shell}>
    <div className={styles.heading}>
      <div>
        <h1>Reading Diary</h1>
        <p>Track your reading journey through time.</p>
      </div>
      <button className={styles.newEntry} type="button" onClick={() => { setComposing(true); setFeedback("") }} disabled={!data.titleOptions.length}>
        <Plus size={16} aria-hidden="true" />New entry
      </button>
    </div>
    {feedback && <p className={styles.feedback} role="status">{feedback}</p>}
    <NewEntryDialog open={composing} onClose={() => setComposing(false)} onSaved={() => setFeedback("Diary entry saved.")} titles={data.titleOptions} entries={data.allEntries} />

    <DiaryFilters search={search} authors={data.authors} titles={data.titles} />

    {!data.entries.length ? <div className={styles.empty}>
      <div className={styles.emptyIcon}><BookOpen size={32} aria-hidden="true" /></div>
      <h2>{data.allEntries.length ? "No matching entries" : "No entries yet"}</h2>
      <p>{data.allEntries.length ? "Try a different filter to see more of your reading journey." : "Start tracking your reading progress by adding your first diary entry."}</p>
    </div> : <div className={styles.timeline}>
      <div className={styles.line} aria-hidden="true" />
      <div className={styles.groups}>
        {[...grouped].map(([date, entries]) => <section className={styles.day} key={date} aria-label={formatDate(date)}>
          <div className={styles.dayHeader}>
            <span className={styles.dayDot} aria-hidden="true" />
            <span className={styles.datePill}>{formatDate(date)}</span>
          </div>
          <div className={styles.dayEntries}>
            {entries.map((entry, index) => <TimelineEntry key={entry.id} entry={entry} side={index % 2 === 0 ? "left" : "right"} search={search} />)}
          </div>
        </section>)}
      </div>
      <span className={styles.endDot} aria-hidden="true" />
    </div>}
  </main>
}

function TimelineEntry({ entry, side, search }: { entry: DiaryEntry; side: "left" | "right"; search: DiarySearch }) {
  return <div className={styles.entry} data-side={side}>
    <span className={styles.connector} aria-hidden="true" />
    <Link to="/diary/$id" params={{ id: entry.id }} search={search} preload="intent" aria-label={`${entry.title}, ${entry.progressPercent}% — open entry`}>
      <div className={styles.card}>
        <div className={styles.cover}>
          {entry.coverUrl
            ? <BookCover src={entry.coverUrl} title={entry.title} alt="" width="220" height="180" sizes="220px" loading="lazy" decoding="async" />
            : <span className={styles.coverFallback}><BookOpen size={24} aria-hidden="true" /></span>}
          {entry.isCompleted && <span className={styles.finished}>Finished</span>}
        </div>
        <div className={styles.cardBody}>
          <div>
            <h3>{entry.title}</h3>
            <p className={styles.author}>{entry.author}</p>
            <GenreDots genres={entry.genres} />
          </div>
          <div className={styles.progress} data-progress={progressBand(entry.progressPercent)}>
            <div className={styles.progressRow}><span>Progress</span><strong>{entry.progressPercent}%</strong></div>
            <progress className={styles.bar} max={100} value={entry.progressPercent} aria-label="Reading progress" />
            <p className={styles.measure}>{progressMeasure(entry)}</p>
          </div>
        </div>
      </div>
    </Link>
    {entry.noteHtml && <aside className={styles.notePreview} aria-label="Diary note preview">
      <div className={styles.noteContent} dangerouslySetInnerHTML={{ __html: entry.noteHtml }} />
    </aside>}
  </div>
}

function DiaryFilters({ search, authors, titles }: { search: DiarySearch; authors: string[]; titles: string[] }) {
  const navigate = useNavigate({ from: "/diary" })
  const selectedGenres = normalizeGenres(search.genres)
  const go = (next: Partial<DiarySearch> & { filterBy: DiaryFilter }) => void navigate({ search: normalizeDiarySearch(next) })

  function toggleGenre(genre: Genre) {
    const next = selectedGenres.includes(genre) ? selectedGenres.filter((value) => value !== genre) : [...selectedGenres, genre]
    go({ filterBy: "genre", genres: next.join(",") })
  }

  return <div className={styles.filters}>
    <div className={styles.filterRow}>
      <span id="diary-filter-label">Filter by</span>
      <select className={ui.field} aria-labelledby="diary-filter-label" value={search.filterBy} onChange={(event) => go({ filterBy: event.target.value as DiaryFilter })}>
        <option value="none">None</option>
        <option value="genre">Genre</option>
        <option value="author">Author</option>
        <option value="title">Title</option>
      </select>
    </div>
    {search.filterBy === "genre" && <div className={styles.genreScroll}><GenreOptions name="diaryGenre" legend="Filter diary by genre" selected={selectedGenres} onToggle={toggleGenre} /></div>}
    {search.filterBy === "author" && <SearchableSelect value={search.author} placeholder="Select author" options={authors} onSelect={(author) => go({ filterBy: "author", author })} />}
    {search.filterBy === "title" && <SearchableSelect value={search.title} placeholder="Select title" options={titles} onSelect={(title) => go({ filterBy: "title", title })} />}
  </div>
}

function SearchableSelect({ value, placeholder, options, onSelect }: { value: string; placeholder: string; options: string[]; onSelect: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const root = useRef<HTMLDivElement>(null)
  const sorted = useMemo(() => options.slice().sort((a, b) => a.localeCompare(b)), [options])
  const matches = sorted.filter((option) => option.toLowerCase().includes(query.trim().toLowerCase()))

  useEffect(() => {
    if (!open) return
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    document.addEventListener("pointerdown", close)
    return () => document.removeEventListener("pointerdown", close)
  }, [open])

  return <div className={styles.combo} ref={root} onKeyDown={(event) => { if (event.key === "Escape") setOpen(false) }}>
    <button className={styles.comboTrigger} type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => { setOpen((current) => !current); setQuery("") }}>
      {value || placeholder}<ChevronsUpDown size={16} aria-hidden="true" />
    </button>
    {open && <div className={styles.comboPanel}>
      <input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${placeholder.toLowerCase()}...`} aria-label={placeholder} />
      {matches.length ? <ul role="listbox" aria-label={placeholder}>
        {matches.map((option) => <li key={option}><button type="button" role="option" aria-selected={option === value} onClick={() => { onSelect(option); setOpen(false) }}>{option}</button></li>)}
      </ul> : <p className={styles.comboEmpty}>No results.</p>}
    </div>}
  </div>
}

function NewEntryDialog({ open, onClose, onSaved, titles, entries }: {
  open: boolean
  onClose: () => void
  onSaved: () => void
  titles: TitleOption[]
  entries: DiaryEntry[]
}) {
  const queryClient = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [list, setList] = useState<ListType>("to-read")
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<TitleOption | null>(null)
  const [mode, setMode] = useState<"pages" | "audiobook">("pages")
  const [current, setCurrent] = useState(0)
  const [total, setTotal] = useState(300)
  const [noteHtml, setNoteHtml] = useState("")
  const [noteText, setNoteText] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!open) return
    setStep(1); setList("to-read"); setQuery(""); setSelected(null)
    setMode("pages"); setCurrent(0); setTotal(300); setNoteHtml(""); setNoteText(""); setError("")
  }, [open])

  const visible = titles.filter((title) => title.listTypes.includes(list)
    && `${title.title} ${title.author}`.toLowerCase().includes(query.trim().toLowerCase()))
  const valid = Boolean(selected) && total > 0 && current >= 0 && current <= total

  function choose(title: TitleOption) {
    setSelected(title)
    const progress = title.progress
    if (progress?.totalPages != null || progress?.currentPage != null) {
      setMode("pages"); setCurrent(progress.currentPage ?? 0); setTotal(progress.totalPages ?? 300)
    } else if (progress?.totalMinutes != null || progress?.minutesListened != null) {
      setMode("audiobook"); setCurrent(progress.minutesListened ?? 0); setTotal(progress.totalMinutes ?? 600)
    } else {
      setMode("pages"); setCurrent(0); setTotal(300)
    }
    // Saving again today updates today's entry, so start from its note.
    const todays = entries.find((entry) => entry.titleId === title.id && entry.entryDate === today())
    setNoteHtml(todays?.noteHtml ?? ""); setNoteText(todays?.noteText ?? "")
  }

  async function submit() {
    if (!selected || !valid) return
    setSaving(true)
    setError("")
    const progress = mode === "pages"
      ? { mode, currentPage: current, totalPages: total }
      : { mode, minutesListened: current, totalMinutes: total }
    try {
      const response = await fetch("/api/diary", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ titleId: selected.id, progress, noteText, noteHtml }),
      })
      const body = await response.json().catch(() => null) as { error?: string } | null
      if (!response.ok) throw new Error(body?.error ?? "Failed to save diary entry")
      await queryClient.invalidateQueries({ queryKey: ["diary"] })
      onSaved()
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to save diary entry")
    } finally {
      setSaving(false)
    }
  }

  return <Dialog open={open} onDismiss={onClose} title="New diary entry" pending={saving} wide>
    {!titles.length ? <p className={styles.muted}>Add a title to your lists to start a diary entry.</p> : <div className={styles.steps}>
      {step === 1 && <>
        <div className={styles.tabs} role="group" aria-label="Reading list">
          <button type="button" aria-pressed={list === "to-read"} onClick={() => { setList("to-read"); if (selected && !selected.listTypes.includes("to-read")) setSelected(null) }}>Planned Reading</button>
          <button type="button" aria-pressed={list === "current-reading"} onClick={() => { setList("current-reading"); if (selected && !selected.listTypes.includes("current-reading")) setSelected(null) }}>Current Reading</button>
        </div>
        <label className={styles.pickLabel}>Choose a title
          <input className={ui.field} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search Planned or Current Reading" />
        </label>
        <ul className={styles.pickList} aria-label="Titles">
          {visible.map((title) => <li key={title.id}><button type="button" aria-pressed={selected?.id === title.id} onClick={() => choose(title)}>
            <strong>{title.title}</strong><small>{title.author}</small>
          </button></li>)}
          {!visible.length && <li className={styles.pickEmpty}>No matches.</li>}
        </ul>
        <div className={ui.footer}>
          <button className={`${ui.button} ${ui.outline}`} type="button" onClick={onClose}>Cancel</button>
          <button className={ui.button} type="button" disabled={!selected} onClick={() => setStep(2)}>Continue</button>
        </div>
      </>}
      {step === 2 && selected && <>
        <ReadingProgressFields mode={mode} current={current} total={total} onCurrentChange={setCurrent} onTotalChange={setTotal}
          onModeChange={(value) => { setMode(value); setCurrent(0); setTotal(value === "pages" ? 300 : 600) }} />
        <div className={ui.footer}>
          <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => setStep(1)}>Back</button>
          <button className={ui.button} type="button" disabled={!valid} onClick={() => setStep(3)}>Continue</button>
        </div>
      </>}
      {step === 3 && selected && <>
        <div className={styles.pickLabel}>Diary note
          <RichTextEditor label="Diary note" value={noteHtml} placeholder="Add a note about this reading session..." disabled={saving}
            onChange={(html, text) => { setNoteHtml(html); setNoteText(text) }} />
        </div>
        {error && <p className={ui.error} role="alert">{error}</p>}
        <div className={ui.footer}>
          <button className={`${ui.button} ${ui.outline}`} type="button" onClick={() => setStep(2)} disabled={saving}>Back</button>
          <button className={ui.button} type="button" onClick={submit} disabled={saving || !valid}>{saving ? "Saving…" : noteText.trim() ? "Submit" : "Skip"}</button>
        </div>
      </>}
    </div>}
  </Dialog>
}
