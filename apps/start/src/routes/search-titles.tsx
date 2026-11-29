import { createFileRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router"
import { useEffect, useState, type FormEvent } from "react"
import { GENRES, normalizeCatalogSearch, normalizeGenres, type CatalogSearch, type Genre } from "../features/titles/catalog"
import { getCatalogSearchPage } from "../features/titles/catalog.functions"
import type { ExternalCatalogTitle } from "../features/titles/external.server"
import styles from "../features/titles/catalog.module.css"
import externalStyles from "../features/titles/external-catalog.module.css"
import { BookCover } from "../components/book-cover"

export const Route = createFileRoute("/search-titles")({
  validateSearch: (search) => normalizeCatalogSearch(search),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getCatalogSearchPage({ data: deps }),
  head: () => ({ meta: [
    { title: "Search Titles | Bookworm" },
    { name: "description", content: "Search the Bookworm catalog by title, author, and genre." },
  ] }),
  component: SearchTitlesPage,
})

const rootRoute = getRouteApi("__root__")
type Suggestion = { id: string; title: string; author: string }

function CatalogSearchForm({ search, canSearchExternal }: { search: CatalogSearch; canSearchExternal: boolean }) {
  const navigate = useNavigate({ from: Route.fullPath })
  const initialTitle = search.title || search.q
  const [title, setTitle] = useState(initialTitle)
  const [author, setAuthor] = useState(search.author)
  const [genres, setGenres] = useState(() => normalizeGenres(search.genres))
  const [includeExternal, setIncludeExternal] = useState(search.includeExternal && canSearchExternal)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [matches, setMatches] = useState<{ key: string; results: Suggestion[] }>()
  const params = new URLSearchParams()
  if (title.trim()) params.set("title", title.trim())
  if (author.trim()) params.set("author", author.trim())
  if (!includeExternal && genres.length) params.set("genres", genres.join(","))
  const lookup = params.toString()
  const showLookup = showSuggestions && Boolean(title.trim() || author.trim())
    && (title.trim() !== initialTitle || author.trim() !== search.author)
  const suggestions = showLookup && matches?.key === lookup ? matches.results : []

  useEffect(() => {
    if (!showLookup) return
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/track-reading/suggestions?${lookup}`, { signal: controller.signal })
        if (!response.ok) return
        const { results }: { results: Suggestion[] } = await response.json()
        if (!controller.signal.aborted) setMatches({ key: lookup, results })
      } catch {
        // The main search remains available if suggestions cannot load.
      }
    }, 200)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [lookup, showLookup])

  function runSearch(external: boolean, selectedGenres = genres) {
    setShowSuggestions(false)
    void navigate({
      to: "/search-titles",
      search: normalizeCatalogSearch({ title, author, genres: external ? "" : selectedGenres.join(","), includeExternal: external }),
    })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    runSearch(includeExternal)
  }

  function toggleGenre(genre: Genre) {
    const next = genres.includes(genre) ? genres.filter((value) => value !== genre) : [...genres, genre]
    setGenres(next)
    if (!title.trim() && !author.trim()) runSearch(false, next)
  }

  return (
    <form
      className={styles.searchForm}
      onSubmit={submit}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false)
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setShowSuggestions(false)
      }}
    >
      <div className={styles.fields}>
        <label>Title<input name="title" type="search" maxLength={100} value={title} placeholder="Search by title" onFocus={() => setShowSuggestions(true)} onChange={(event) => { setTitle(event.target.value); setShowSuggestions(true) }} /></label>
        <label>Author<input name="author" type="search" maxLength={100} value={author} placeholder="Search by author" onFocus={() => setShowSuggestions(true)} onChange={(event) => { setAuthor(event.target.value); setShowSuggestions(true) }} /></label>
      </div>
      {suggestions.length > 0 && <ul className={styles.suggestions} aria-label="Suggested titles">
        {suggestions.map((suggestion) => <li key={suggestion.id}>
          <Link to="/titles/$id" params={{ id: suggestion.id }}>{suggestion.title} · {suggestion.author}</Link>
        </li>)}
      </ul>}
      <fieldset className={styles.genres} disabled={includeExternal}>
        <legend>Genres</legend>
        {GENRES.map((genre) => (
          <label className={styles.genreOption} data-genre={genre} key={genre}>
            <input type="checkbox" name="genre" value={genre} checked={genres.includes(genre)} onChange={() => toggleGenre(genre)} />
            <span>{genre}</span>
          </label>
        ))}
      </fieldset>
      <label className={externalStyles.externalToggle}>
        <input type="checkbox" name="includeExternal" checked={includeExternal} disabled={!canSearchExternal} onChange={(event) => {
          const checked = event.target.checked
          setIncludeExternal(checked)
          if (title.trim() || author.trim() || search.includeExternal || search.genres) runSearch(checked)
        }} />
        Include Google Books results{canSearchExternal ? "" : " (sign-in required)"}
      </label>
      <button className={styles.submit} type="submit">Search catalog</button>
    </form>
  )
}

function SearchTitlesPage() {
  const search = Route.useSearch()
  const viewer = rootRoute.useLoaderData()
  const { titles, external } = Route.useLoaderData()
  const active = Boolean(search.q || search.title || search.author || search.genres)

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <div className={styles.heading}>
          <p className={styles.eyebrow}>Find your next read</p>
          <h1>Search Titles</h1>
          <p>Browse the local Bookworm catalog by title, author, or genre.</p>
        </div>

        <CatalogSearchForm
          key={JSON.stringify(search)}
          search={search}
          canSearchExternal={Boolean(viewer)}
        />

        {external.status === "signed-out" ? <p className={styles.notice}>Sign in to search Google Books and submit new titles.</p> : null}
        {external.status === "query-required" ? <p className={styles.notice}>Enter a title or author to search Google Books.</p> : null}
        {external.status === "unavailable" ? <p className={styles.notice}>Google Books is temporarily unavailable. Local results are still shown.</p> : null}
        <div className={styles.resultHeader}>
          <h2>{active ? "Results" : "Browse titles"}</h2>
          <span>{titles.length} {titles.length === 1 ? "title" : "titles"}</span>
        </div>
        {titles.length === 0 ? <p className={styles.empty}>No titles matched this search.</p> : (
          <div className={styles.grid}>
            {titles.map((title) => (
              <Link key={title.id} to="/titles/$id" params={{ id: title.id }} className={styles.card} preload="intent">
                <div className={styles.cover}>
                  {title.coverUrl ? <BookCover src={title.coverUrl} alt="" width="210" height="315" sizes="(max-width: 600px) 42vw, 210px" loading="lazy" decoding="async" /> : <span aria-hidden="true">B</span>}
                </div>
                <div className={styles.cardContent}>
                  <h3>{title.title}</h3>
                  <p>by {title.author}</p>
                  {title.year ? <small>{title.year}</small> : null}
                  {title.genres.length ? <div className={styles.tags}>{title.genres.map((genre) => <span data-genre={genre} key={genre}>{genre}</span>)}</div> : null}
                </div>
              </Link>
            ))}
          </div>
        )}

        {external.status === "ok" ? <>
          <div className={styles.resultHeader}>
            <h2>Google Books</h2>
            <span>{external.titles.length} external {external.titles.length === 1 ? "title" : "titles"}</span>
          </div>
          {external.titles.length ? <div className={externalStyles.externalGrid}>{external.titles.map((title) => <ExternalTitleCard key={title.volumeId} title={title} />)}</div> : <p className={styles.empty}>No Google Books titles matched this search.</p>}
        </> : null}
      </main>
    </div>
  )
}

function ExternalTitleCard({ title }: { title: ExternalCatalogTitle }) {
  const [genres, setGenres] = useState<Genre[]>([])
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState("")

  function toggle(genre: Genre) {
    setGenres((current) => current.includes(genre) ? current.filter((item) => item !== genre) : [...current, genre])
  }

  async function submit() {
    if (!genres.length) { setFeedback("Choose at least one genre."); return }
    setBusy(true); setFeedback("")
    try {
      const response = await fetch("/api/titles/external", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ volumeId: title.volumeId, genres }) })
      const body = await response.json().catch(() => null) as { error?: string } | null
      setFeedback(response.ok ? "Submitted for staff review." : body?.error ?? "Could not submit this title.")
    } catch {
      setFeedback("Could not submit this title.")
    } finally {
      setBusy(false)
    }
  }

  return <article className={externalStyles.externalCard}>
    <div className={externalStyles.externalCover}>{title.coverUrl ? <BookCover src={title.coverUrl} alt="" width="150" height="225" sizes="150px" loading="lazy" decoding="async" /> : <span aria-hidden="true">B</span>}</div>
    <div className={externalStyles.externalContent}>
      <h3>{title.title}</h3><p>by {title.author}</p>{title.year ? <small>{title.year}</small> : null}
      {title.localTitleId ? <Link className={externalStyles.submitLink} to="/titles/$id" params={{ id: title.localTitleId }}>View in Bookworm</Link> : <>
        <fieldset className={externalStyles.externalGenres}><legend>Genres for review</legend>{GENRES.map((genre) => <label className={styles.genreOption} data-genre={genre} key={genre}><input type="checkbox" checked={genres.includes(genre)} onChange={() => toggle(genre)} /><span>{genre}</span></label>)}</fieldset>
        <button type="button" className={styles.submit} disabled={busy} onClick={() => void submit()}>{busy ? "Submitting…" : "Submit to Bookworm"}</button>
        {feedback ? <p className={externalStyles.feedback} role="status">{feedback}</p> : null}
      </>}
    </div>
  </article>
}
