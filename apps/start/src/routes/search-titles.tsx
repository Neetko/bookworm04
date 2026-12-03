import { createFileRoute, getRouteApi, Link, useNavigate } from "@tanstack/react-router"
import { Search } from "lucide-react"
import { useEffect, useState, type FormEvent, type ReactNode } from "react"
import { normalizeCatalogSearch, normalizeGenres, type CatalogSearch, type Genre } from "../features/titles/catalog"
import { getCatalogSearchPage } from "../features/titles/catalog.functions"
import { GenreDots, GenreOptions } from "../features/titles/genre-options"
import { IngestDialog } from "../features/titles/ingest-dialog"
import styles from "../features/titles/catalog.module.css"
import externalStyles from "../features/titles/external-catalog.module.css"
import { BookCover } from "../components/book-cover"
import ui from "../components/bookworm-ui.module.css"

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
        <label className={ui.iconField}><Search size={16} aria-hidden="true" /><input className={ui.field} aria-label="Title" name="title" type="search" maxLength={100} value={title} placeholder="Title (press Enter)" onFocus={() => setShowSuggestions(true)} onChange={(event) => { setTitle(event.target.value); setShowSuggestions(true) }} /></label>
        <input className={ui.field} aria-label="Author" name="author" type="search" maxLength={100} value={author} placeholder="Author (optional)" onFocus={() => setShowSuggestions(true)} onChange={(event) => { setAuthor(event.target.value); setShowSuggestions(true) }} />
      </div>
      {suggestions.length > 0 && <ul className={styles.suggestions} aria-label="Suggested titles">
        {suggestions.map((suggestion) => <li key={suggestion.id}>
          <Link to="/titles/$id" params={{ id: suggestion.id }}>{suggestion.title} · {suggestion.author}</Link>
        </li>)}
      </ul>}
      <label className={externalStyles.externalToggle}>
        <input type="checkbox" role="switch" name="includeExternal" checked={includeExternal} disabled={!canSearchExternal} onChange={(event) => {
          const checked = event.target.checked
          setIncludeExternal(checked)
          if (title.trim() || author.trim() || search.includeExternal || search.genres) runSearch(checked)
        }} />
        Include external results
      </label>
      <GenreOptions name="genre" legend="Filter by genre" selected={genres} onToggle={toggleGenre} disabled={includeExternal} />
      <button className={ui.visuallyHidden} type="submit" tabIndex={-1}>Search catalog</button>
    </form>
  )
}

function SearchTitlesPage() {
  const search = Route.useSearch()
  const viewer = rootRoute.useLoaderData()?.viewer ?? null
  const { titles, external } = Route.useLoaderData()
  const active = Boolean(search.q || search.title || search.author || search.genres)
  const externalTitles = external.status === "ok" ? external.titles : []

  return (
    <div className={styles.page}>
      <main className={styles.main}>
        <h1 className={styles.heading}>Search Titles</h1>
        <CatalogSearchForm
          key={JSON.stringify(search)}
          search={search}
          canSearchExternal={Boolean(viewer)}
        />

        {!viewer ? <p className={styles.notice}>Guests can browse local Bookworm titles. <Link to="/auth">Sign in</Link> to search external sources or ingest new titles.</p> : null}
        {external.status === "query-required" ? <p className={styles.notice}>Enter a title or author to search Google Books.</p> : null}
        {external.status === "unavailable" ? <p className={styles.notice}>Google Books is temporarily unavailable. Local results are still shown.</p> : null}
        {externalTitles.length ? <p className={styles.notice}>External results powered by Google Books.</p> : null}
        {titles.length || externalTitles.length ? <div className={styles.results}>
          {titles.map((title) => <CatalogResult key={title.id} title={title} localId={title.id} genres={title.genres} />)}
          {externalTitles.map((title) => <CatalogResult key={title.volumeId} title={title} localId={title.localTitleId}>
            {title.localTitleId ? <span className={externalStyles.feedback}>In Bookworm</span> : <IngestDialog title={title} />}
            <a className={externalStyles.feedback} href={`https://books.google.com/books?id=${encodeURIComponent(title.volumeId)}`} target="_blank" rel="noreferrer">View on Google Books</a>
          </CatalogResult>)}
        </div> : <p className={`${styles.empty} ${styles.emptyResults}`}>{active ? "No titles matched this search." : "No titles to browse yet."}</p>}
      </main>
    </div>
  )
}

function CatalogResult({ title, localId, genres, children }: {
  title: { title: string; author: string; year: number | null; coverUrl: string | null }
  localId: string | null
  genres?: Genre[]
  children?: ReactNode
}) {
  return <article className={styles.result} data-local={Boolean(localId)}>
    {localId && <Link className={styles.resultLink} aria-label={`Open ${title.title}`} to="/titles/$id" params={{ id: localId }} preload="intent" />}
    <div className={styles.cover}><BookCover src={title.coverUrl} title={title.title} alt="" width="216" height="324" sizes="(min-width: 1280px) 216px, (min-width: 1120px) 17vw, (min-width: 896px) 22vw, (min-width: 640px) 28vw, 44vw" loading="lazy" decoding="async" /></div>
    <div className={styles.resultBody}>
      <h2>{title.title}</h2>
      <p>by {title.author}</p>
      {title.year || genres?.length ? <div className={styles.resultMeta}>
        {title.year ? <p className={styles.resultYear}>{title.year}</p> : null}
        {genres && <GenreDots genres={genres} />}
      </div> : null}
      {children && <div className={styles.resultActions}>{children}</div>}
    </div>
  </article>
}
