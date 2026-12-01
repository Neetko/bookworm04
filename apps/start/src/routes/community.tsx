import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useState, type FormEvent } from "react"
import { Search } from "lucide-react"
import ui from "../components/bookworm-ui.module.css"
import { normalizeCommunitySearch } from "../features/social/search"
import { getCommunityClubs } from "../features/social/social.functions"
import { normalizeGenres } from "../features/titles/catalog"
import { GenreDots, GenreOptions } from "../features/titles/genre-options"
import styles from "../features/social/social.module.css"

export const Route = createFileRoute("/community")({
  validateSearch: (search) => normalizeCommunitySearch(search),
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => getCommunityClubs({ data: deps }),
  head: () => ({ meta: [{ title: "Community | Bookworm" }, { name: "description", content: "Find book clubs and writer clubs on Bookworm." }] }),
  component: CommunityPage,
})

function CommunityPage() {
  const clubs = Route.useLoaderData()
  const filters = Route.useSearch()
  const navigate = useNavigate()
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [feedback, setFeedback] = useState("")
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void navigate({
      to: "/community",
      search: normalizeCommunitySearch({
        q: form.get("q"),
        t: form.getAll("t").join(","),
        genres: form.getAll("genres").join(","),
      }),
    })
  }
  async function createClub(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreating(true)
    setFeedback("")
    const form = new FormData(event.currentTarget)
    try {
      const response = await fetch("/api/clubs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: form.get("type"), name: form.get("name"), description: form.get("description"), categories: form.getAll("categories") }),
      })
      const body = await response.json().catch(() => null) as { id?: string; error?: string } | null
      if (!response.ok || !body?.id) throw new Error(body?.error ?? "Could not create club")
      await navigate({ to: "/community/clubs/$id/manage", params: { id: body.id } })
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not create club")
    } finally {
      setCreating(false)
    }
  }
  return <div className={styles.page}>
    <main className={styles.main}>
      <h1 className={styles.title}>Community</h1>
      <p className={styles.lead}>Join book clubs and writer clubs, or start your own.</p>
      <div className={styles.communityControls}>
        <form className={styles.communityFilters} onSubmit={submit} key={JSON.stringify(filters)} onChange={(event) => {
          if (event.target instanceof HTMLInputElement && event.target.type === "checkbox") event.currentTarget.requestSubmit()
        }}>
          <div className={styles.clubFilters}>
            <label className={ui.iconField}><Search size={16} aria-hidden="true" /><input className={ui.field} type="search" name="q" aria-label="Search clubs" placeholder="Search clubs…" defaultValue={filters.q} maxLength={100} /></label>
            {[{ value: "book", label: "Book clubs" }, { value: "writer", label: "Writer clubs" }].map((type) => <label className={styles.typeToggle} key={type.value}>
              <input className={ui.visuallyHidden} type="checkbox" name="t" value={type.value} defaultChecked={filters.t.split(",").includes(type.value)} />
              <span className={`${ui.button} ${ui.outline}`}>{type.label}</span>
            </label>)}
          </div>
          <GenreOptions name="genres" legend="Club genres" defaults={normalizeGenres(filters.genres)} />
          <button type="submit" tabIndex={-1} className={ui.visuallyHidden}>Apply club filters</button>
        </form>
        <button className={ui.button} type="button" aria-expanded={showCreate} onClick={() => setShowCreate((value) => !value)}>Create your own!</button>
      </div>
      {showCreate && <section className={styles.card} aria-label="Create a club"><form className={styles.form} onSubmit={createClub}>
        <label>Type<select className={styles.select} name="type"><option value="book">Book club</option><option value="writer">Writer club</option></select></label>
        <label>Name<input className={styles.input} name="name" maxLength={200} required /></label>
        <label className={styles.full}>Description<textarea name="description" maxLength={5000} rows={4} /></label>
        <div className={`${styles.full} ${styles.createGenres}`}><p>Categories (optional)</p><GenreOptions name="categories" legend="Club categories" /></div>
        <button className={styles.button} type="submit" disabled={creating}>{creating ? "Creating…" : "Create club"}</button>{feedback && <p className={styles.feedback} role="status">{feedback}</p>}
      </form></section>}
      {clubs.length ? <div className={`${styles.grid} ${styles.clubGrid}`}>{clubs.map((club) => <Link className={styles.clubCard} key={club.id} to="/community/clubs/$id" params={{ id: club.id }} search={{}} preload="intent">
        <div className={styles.clubCardHeading}>
          <div><h2>{club.name}</h2><div className={styles.clubBadges}>
            <span data-writer={club.type === "writer"}>{club.type === "writer" ? "Writer club" : "Book club"}</span>
            {club.joinPolicy && <span>{club.joinPolicy === "open" ? "Open" : club.joinPolicy === "approval_required" ? "Approval required" : "Invite only"}</span>}
          </div></div>
          {club.avatarUrl && <img src={club.avatarUrl} width="48" height="48" alt="" />}
        </div>
        <p>{club.description || "No description yet."}</p>
        {club.currentReading && <small>Currently reading: {club.currentReading}</small>}
        <GenreDots genres={club.categories} />
      </Link>)}</div> : <p className={styles.empty}>No clubs found.</p>}
    </main>
  </div>
}
