import { GENRES, type Genre } from "./catalog"

/**
 * Suggests canonical genres for a title from the metadata Google Books and Open Library
 * already return during ingest. Nothing here is fetched: callers pass what they have.
 *
 * - Google `categories` are publisher BISAC paths ("Fiction / Thrillers / Crime"), the most
 *   reliable genre signal, but only present on the per-volume endpoint.
 * - Open Library `subject` is rich for well-known works and noisy (awards, places, other
 *   languages, combined headings), so each source is scored relative to its own strongest
 *   genre rather than by raw hit counts.
 * - Library classifications (LCC class P, Dewey 800s or "[Fic]") separate literature from
 *   non-fiction far more reliably than subjects do.
 */
export type GenreEvidence = {
  categories?: readonly string[]
  subjects?: readonly string[]
  lcc?: readonly string[]
  ddc?: readonly string[]
  description?: string | null
}

type StoryGenre = Exclude<Genre, "NON-FICTION">

const SOURCE_WEIGHT = { categories: 1, subjects: 0.7, description: 0.25 } as const
const MIN_SCORE = 0.4
const RELATIVE_TO_TOP = 0.5
const MAX_GENRES = 3

const KEYWORDS: Record<StoryGenre, RegExp> = {
  HORROR: /\b(horror|ghosts?|haunted|haunting|vampires?|zombies?|werewol(f|ves)|occult)\b/,
  ROMANCE: /\b(romance|romantic|love stor(y|ies))\b/,
  FANTASY: /\b(fantasy|fantastic fiction|magic|magicians?|wizards?|witch(es|craft)?|dragons?|fair(y|ies)|elves|sword and sorcery)\b/,
  "SCI-FI": /\b(science[ -]fiction|sci-fi|space opera|dystopia[ns]?|cyberpunk|time travel|extraterrestrial|robots?|space warfare)\b/,
  ADVENTURE: /\b(adventure|adventures|quests?|sea stories|survival|treasure hunt|swashbuckl\w*)\b/,
  MYSTERY: /\b(myster(y|ies)|detectives?|crime|thrillers?|suspense|sleuths?|police procedural|noir|murders?|espionage|spies|spy stories)\b/,
}
const STORY_GENRES = Object.keys(KEYWORDS) as StoryGenre[]

/** Top-level BISAC headings that are imaginative literature rather than non-fiction. */
const LITERATURE_HEADINGS = new Set(["fiction", "juvenile fiction", "young adult fiction", "comics & graphic novels", "poetry", "drama", "literary collections"])

const clean = (values: readonly string[] | undefined) =>
  (values ?? []).filter((value): value is string => typeof value === "string").map((value) => value.toLowerCase().trim()).filter(Boolean)

/** Genre hits per entry; headings naming three or more genres ("Science fiction, fantasy, horror") say nothing. */
function genresIn(entry: string): StoryGenre[] {
  const found = STORY_GENRES.filter((genre) => KEYWORDS[genre].test(entry))
  return found.length >= 3 ? [] : found
}

/** Each genre's share of the source's strongest genre, scaled by the source weight. */
function scoreSource(entries: readonly string[], weight: number, scores: Map<Genre, number>) {
  const hits = new Map<StoryGenre, number>()
  for (const entry of entries) for (const genre of genresIn(entry)) hits.set(genre, (hits.get(genre) ?? 0) + 1)
  const strongest = Math.max(0, ...hits.values())
  if (!strongest) return
  for (const [genre, count] of hits) scores.set(genre, (scores.get(genre) ?? 0) + weight * (count / strongest))
}

/** Share (0–1) of entries voting for literature vs non-fiction, or null when a source has no opinion. */
function share(votes: Array<"literature" | "nonfiction" | null>) {
  const cast = votes.filter((vote) => vote !== null)
  if (!cast.length) return null
  const literature = cast.filter((vote) => vote === "literature").length / cast.length
  return { literature, nonfiction: 1 - literature }
}

function nonFictionScore(evidence: GenreEvidence): { literature: number; nonfiction: number } {
  const sources = [
    { weight: 1, votes: share(clean(evidence.categories).map((category) => LITERATURE_HEADINGS.has(category.split("/")[0].trim()) ? "literature" : "nonfiction")) },
    // LCC from Open Library looks like "PS-3558.00000000.E63 D8 1965"; class P is language and literature.
    { weight: 0.9, votes: share(clean(evidence.lcc).map((lcc) => { const letters = /^[a-z]{1,3}/.exec(lcc)?.[0]; return letters ? (letters.startsWith("p") ? "literature" : "nonfiction") : null })) },
    // Dewey 800s are literature; "[Fic]" is the Library of Congress fiction marker. Literature wins
    // over stray entries such as 428 (an English-learner edition of a novel).
    { weight: 0.9, votes: (() => {
      const ddc = clean(evidence.ddc)
      if (ddc.some((value) => value === "[fic]" || value === "fic" || /^8\d\d/.test(value))) return { literature: 1, nonfiction: 0 }
      return share(ddc.map((value) => /^\d{3}/.test(value) || value === "b" ? "nonfiction" : null))
    })() },
    { weight: 0.7, votes: (() => {
      const subjects = clean(evidence.subjects)
      if (subjects.some((subject) => /\b(fiction|novels?)\b/.test(subject) && !/\bnon-?fiction\b/.test(subject))) return { literature: 1, nonfiction: 0 }
      return share(subjects.map((subject) => /\bjuvenile literature\b|\bnon-?fiction\b/.test(subject) ? "nonfiction" : null))
    })() },
  ]
  let literature = 0
  let nonfiction = 0
  for (const { weight, votes } of sources) {
    if (!votes) continue
    literature += weight * votes.literature
    nonfiction += weight * votes.nonfiction
  }
  return { literature, nonfiction }
}

/** Canonical genres, most relevant first, or an empty list when the metadata has no clear signal. */
export function classifyGenres(evidence: GenreEvidence): Genre[] {
  const scores = new Map<Genre, number>()
  scoreSource(clean(evidence.categories), SOURCE_WEIGHT.categories, scores)
  scoreSource(clean(evidence.subjects), SOURCE_WEIGHT.subjects, scores)
  const description = (evidence.description ?? "").replace(/<[^>]*>/g, " ").toLowerCase()
  if (description) scoreSource(description.split(/[.!?]+\s/), SOURCE_WEIGHT.description, scores)

  const { literature, nonfiction } = nonFictionScore(evidence)
  const isNonFiction = nonfiction >= 0.9 && nonfiction > literature

  const top = Math.max(0, ...scores.values())
  const story = [...scores.entries()]
    .filter(([, score]) => score >= MIN_SCORE && score >= top * RELATIVE_TO_TOP)
    .sort(([a, scoreA], [b, scoreB]) => scoreB - scoreA || GENRES.indexOf(a) - GENRES.indexOf(b))
    .map(([genre]) => genre)

  return (isNonFiction ? ["NON-FICTION" as const, ...story] : story).slice(0, MAX_GENRES)
}
