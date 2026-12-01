/**
 * Google Books reports the year of the specific edition it returns, which is often a reprint or
 * translation. Open Library tracks the work's `first_publish_year`, so we prefer the earliest of
 * the two whenever Open Library can identify the work.
 */

type OpenLibraryDoc = { title?: unknown; author_name?: unknown; first_publish_year?: unknown; isbn?: unknown }

const MIN_YEAR = 1000
const currentYearCeiling = () => new Date().getUTCFullYear() + 5
const validYear = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= MIN_YEAR && value <= currentYearCeiling() ? value : null

const normalize = (value: string) => value
  .normalize("NFKD")
  .replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/^(the|a|an)\s+/, "")
  .replace(/[^a-z0-9]+/g, " ")
  .trim()

export function earliestYear(...years: Array<number | null | undefined>): number | null {
  const valid = years.map(validYear).filter((year): year is number => year !== null)
  return valid.length ? Math.min(...valid) : null
}

async function searchOpenLibrary(params: Record<string, string>): Promise<OpenLibraryDoc[]> {
  const url = new URL("https://openlibrary.org/search.json")
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  url.searchParams.set("fields", "title,author_name,first_publish_year,isbn")
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 4_000)
  try {
    const response = await fetch(url, { headers: { Accept: "application/json" }, signal: controller.signal })
    if (!response.ok) return []
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > 1_500_000) return []
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { docs?: unknown }
    return Array.isArray(payload.docs) ? payload.docs.filter((doc): doc is OpenLibraryDoc => Boolean(doc) && typeof doc === "object") : []
  } catch {
    return []
  } finally {
    clearTimeout(timeout)
  }
}

const cleanIsbn = (isbn: string) => isbn.replace(/[\s-]/g, "").toUpperCase()

const docIsbns = (doc: OpenLibraryDoc) =>
  Array.isArray(doc.isbn) ? doc.isbn.filter((isbn): isbn is string => typeof isbn === "string").map((isbn) => isbn.replace(/[\s-]/g, "")) : []

/** One Open Library request for many ISBNs; returns ISBN → first publish year of its work. */
export async function firstPublishYearsByIsbn(isbns: string[]): Promise<Map<string, number>> {
  const wanted = [...new Set(isbns.map(cleanIsbn).filter((isbn) => /^(?:\d{13}|\d{9}[\dX])$/.test(isbn)))].slice(0, 20)
  const years = new Map<string, number>()
  if (!wanted.length) return years
  const docs = await searchOpenLibrary({ q: wanted.map((isbn) => `isbn:${isbn}`).join(" OR "), limit: "40" })
  for (const doc of docs) {
    const year = validYear(doc.first_publish_year)
    if (year === null) continue
    const editions = new Set(docIsbns(doc).map(cleanIsbn))
    for (const isbn of wanted) {
      if (editions.has(isbn)) years.set(isbn, earliestYear(years.get(isbn), year) ?? year)
    }
  }
  return years
}

/** Title + author match, used when no ISBN is known or the ISBN is not in Open Library. */
export async function firstPublishYearByTitle(title: string, author: string): Promise<number | null> {
  const wantedTitle = normalize(title)
  if (!wantedTitle) return null
  const wantedAuthor = normalize(author)
  const docs = await searchOpenLibrary({ title: title.slice(0, 200), ...(wantedAuthor && author !== "Unknown author" ? { author: author.slice(0, 200) } : {}), limit: "10" })
  // Open Library ranks the canonical work first; later loose matches can carry bad dates.
  const match = docs.find((doc) => {
    if (typeof doc.title !== "string") return false
    const docTitle = normalize(doc.title)
    if (docTitle !== wantedTitle && !docTitle.startsWith(`${wantedTitle} `)) return false
    if (!wantedAuthor) return true
    const authors = Array.isArray(doc.author_name) ? doc.author_name.filter((name): name is string => typeof name === "string").map(normalize) : []
    const surname = wantedAuthor.split(" ").at(-1) ?? wantedAuthor
    return authors.some((name) => name.includes(surname))
  })
  return match ? validYear(match.first_publish_year) : null
}

export async function lookupFirstPublishYear(input: { title: string; author: string; isbn: string | null }): Promise<number | null> {
  if (input.isbn) {
    const byIsbn = (await firstPublishYearsByIsbn([input.isbn])).get(cleanIsbn(input.isbn))
    if (byIsbn) return byIsbn
  }
  return firstPublishYearByTitle(input.title, input.author)
}
