// Cover pipeline: find a genuine published cover for each catalog title and link to it.
//
//   Sources, first genuine cover wins:
//     the title's current URL (if it is an allowed host and still loads)
//     -> Open Library edition by ISBN -> Open Library title/author search
//     -> Google Books volume -> Google Books title/author search
//
// Covers are LINKED, never copied: Open Library asks sites to point <img> at
// covers.openlibrary.org, and the Google APIs Terms forbid keeping permanent copies
// of API content. Each candidate is downloaded once, only to check it is a real cover
// (not a blank or "image not available" placeholder), and then discarded.
// Open Library links use cover IDs, which its rate limit does not apply to.
//
// If no source has a genuine cover the title keeps no cover, is stamped with
// cover_checked_at, and `pnpm covers:backfill` lists it for staff. Nothing is generated.
import type { SupabaseClient } from "@supabase/supabase-js"
import { safePublicImageUrl } from "./images.server"

export type CoverSource = "openlibrary" | "google" | "bundled" | "manual"
export type CoverHints = {
  title: string
  author?: string | null
  isbns?: Array<string | null | undefined>
  googleVolumeId?: string | null
  /** A cover URL already known for this title (current DB value or an ingest result). */
  knownUrl?: string | null
  /** Try knownUrl before the lookups (backfill keeps a title's chosen cover) instead of after them (ingest thumbnails are small). */
  preferKnown?: boolean
}
export type CoverCandidate = { source: "openlibrary" | "google"; url: string; via: string }
export type ResolvedCover = CoverCandidate

const FETCH_TIMEOUT_MS = 6_000
const MAX_IMAGE_BYTES = 3 * 1024 * 1024
const MAX_JSON_BYTES = 1_500_000
const USER_AGENT = "Bookworm/1.0 (catalog cover lookup)"

// Hosts a cover download may start at or be redirected to.
const imageHosts = [/^covers\.openlibrary\.org$/, /^(?:[a-z0-9-]+\.)*archive\.org$/, /^books\.google\.com$/, /^books\.googleusercontent\.com$/]
const bundledCoverPath = /^\/demo-covers\/[a-z0-9-]{1,80}\.webp$/

function allowedImageUrl(url: URL) {
  return url.protocol === "https:" && !url.port && !url.username && !url.password && imageHosts.some((host) => host.test(url.hostname))
}

function timeoutSignal(deadline: number | undefined) {
  const remaining = deadline ? Math.max(0, deadline - Date.now()) : FETCH_TIMEOUT_MS
  return AbortSignal.timeout(Math.min(FETCH_TIMEOUT_MS, remaining))
}

async function readCapped(response: Response, max: number): Promise<Buffer | null> {
  const stated = Number(response.headers.get("content-length"))
  if (Number.isFinite(stated) && stated > max) return null
  if (!response.body) return null
  const chunks: Uint8Array[] = []
  let total = 0
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > max) { await reader.cancel(); return null }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

async function fetchJson(url: URL, deadline?: number): Promise<unknown | null> {
  try {
    const response = await fetch(url, { headers: { Accept: "application/json", "User-Agent": USER_AGENT }, signal: timeoutSignal(deadline), cache: "no-store" })
    if (!response.ok) return null
    const bytes = await readCapped(response, MAX_JSON_BYTES)
    return bytes ? JSON.parse(bytes.toString("utf8")) as unknown : null
  } catch {
    return null
  }
}

/** Downloads an image from an allowed cover host, following at most three redirects that stay on allowed hosts. */
export async function downloadCoverImage(raw: string, deadline?: number): Promise<Buffer | null> {
  let url: URL
  try { url = new URL(raw) } catch { return null }
  for (let hop = 0; hop < 4; hop += 1) {
    if (!allowedImageUrl(url)) return null
    let response: Response
    try {
      response = await fetch(url, { redirect: "manual", headers: { Accept: "image/*", "User-Agent": USER_AGENT }, signal: timeoutSignal(deadline), cache: "no-store" })
    } catch {
      return null
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location")
      await response.body?.cancel()
      if (!location) return null
      url = new URL(location, url)
      continue
    }
    if (!response.ok || !(response.headers.get("content-type") ?? "").startsWith("image/")) {
      await response.body?.cancel()
      return null
    }
    try { return await readCapped(response, MAX_IMAGE_BYTES) } catch { return null }
  }
  return null
}

let sharpPromise: Promise<typeof import("sharp")> | null = null
async function getSharp() {
  if (!sharpPromise) sharpPromise = import("sharp")
  const sharpModule = await sharpPromise
  return sharpModule.default ?? sharpModule
}

/**
 * True only for images that look like a real book cover: decodable, at least 80x110,
 * portrait-ish, and not a near-empty placeholder (the blank or "image not available"
 * images sources return when they have no cover).
 */
export async function isGenuineCover(input: Buffer): Promise<boolean> {
  if (input.byteLength < 600) return false
  try {
    const sharp = await getSharp()
    const image = sharp(input, { limitInputPixels: 25_000_000, failOn: "error", animated: false })
    const { width, height } = await image.metadata()
    if (!width || !height || width < 80 || height < 110) return false
    const ratio = height / width
    if (ratio < 1.1 || ratio > 2.2) return false
    const stats = await image.stats()
    // Flat images and near-empty ones are "no cover" placeholders. Google's "image not
    // available" PNG measures ~0.5 entropy; real covers measured 5.7-7.6.
    return stats.entropy >= 1.5 && !stats.channels.slice(0, 3).every((channel) => channel.stdev < 6)
  } catch {
    return false
  }
}

const normalizeText = (value: string) => value
  .normalize("NFKD").replace(/[̀-ͯ]/g, "")
  .toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim()
  .replace(/^(the|a|an) /, "")

/** Loose title/author agreement so a search hit for a different book is not used. */
export function sameBook(want: { title: string; author?: string | null }, got: { title?: unknown; authors?: unknown }) {
  if (typeof got.title !== "string") return false
  const a = normalizeText(want.title.split(":")[0] ?? want.title)
  const b = normalizeText(got.title.split(":")[0] ?? got.title)
  if (!a || !b || !(a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `))) return false
  const author = want.author && !/^unknown/i.test(want.author) ? normalizeText(want.author) : ""
  if (!author) return true
  const surname = author.split(" ").at(-1) ?? author
  const authors = Array.isArray(got.authors) ? got.authors.filter((value): value is string => typeof value === "string") : []
  return authors.length === 0 || authors.some((name) => normalizeText(name).split(" ").includes(surname))
}

export function cleanIsbn(value: string | null | undefined) {
  const isbn = (value ?? "").replace(/[\s-]/g, "").toUpperCase()
  return /^(?:\d{13}|\d{9}[\dX])$/.test(isbn) ? isbn : null
}

/** Largest usable cover link from a Google Books `imageLinks` object. */
export function googleCoverUrl(links: unknown) {
  if (!links || typeof links !== "object") return null
  const record = links as Record<string, unknown>
  for (const key of ["extraLarge", "large", "medium", "small", "thumbnail", "smallThumbnail"]) {
    const value = record[key]
    if (typeof value !== "string") continue
    try {
      const url = new URL(value.replace(/^http:/, "https:"))
      url.searchParams.delete("edge") // drop the page-curl effect
      if (allowedImageUrl(url)) return url.toString()
    } catch { /* next */ }
  }
  return null
}

export const openLibraryCoverUrl = (coverId: number) => `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`

function googleApi(path: string) {
  const url = new URL(`https://www.googleapis.com/books/v1/volumes${path}`)
  const key = process.env.GOOGLE_BOOKS_API_KEY
  if (key) url.searchParams.set("key", key)
  return url
}

/** Yields cover candidates in priority order, querying each source only when the previous ones failed. */
export async function* coverCandidates(hints: CoverHints, deadline?: number): AsyncGenerator<CoverCandidate> {
  const knownSafe = hints.knownUrl ? safePublicImageUrl(hints.knownUrl) : null
  const known: CoverCandidate | null = knownSafe && /^https:/.test(knownSafe) && allowedImageUrl(new URL(knownSafe))
    ? { source: new URL(knownSafe).hostname.endsWith("openlibrary.org") ? "openlibrary" : "google", url: knownSafe, via: "known url" }
    : null
  if (known && hints.preferKnown) yield known

  const isbns = [...new Set((hints.isbns ?? []).map(cleanIsbn).filter((isbn): isbn is string => Boolean(isbn)))].slice(0, 4)
  for (const isbn of isbns) {
    // The edition record gives a cover ID; ID links are not rate limited, ISBN links are.
    const edition = await fetchJson(new URL(`https://openlibrary.org/isbn/${isbn}.json`), deadline) as { covers?: unknown } | null
    const coverId = Array.isArray(edition?.covers) ? edition.covers.find((id): id is number => typeof id === "number" && id > 0) : undefined
    if (coverId) yield { source: "openlibrary", url: openLibraryCoverUrl(coverId), via: `open library isbn ${isbn}` }
  }

  const search = new URL("https://openlibrary.org/search.json")
  search.searchParams.set("title", hints.title.slice(0, 200))
  if (hints.author && !/^unknown/i.test(hints.author)) search.searchParams.set("author", hints.author.slice(0, 200))
  search.searchParams.set("fields", "title,author_name,cover_i")
  search.searchParams.set("limit", "8")
  const openLibrary = await fetchJson(search, deadline) as { docs?: Array<{ title?: unknown; author_name?: unknown; cover_i?: unknown }> } | null
  for (const doc of (openLibrary?.docs ?? []).slice(0, 8)) {
    if (typeof doc.cover_i !== "number" || doc.cover_i <= 0) continue
    if (!sameBook(hints, { title: doc.title, authors: doc.author_name })) continue
    yield { source: "openlibrary", url: openLibraryCoverUrl(doc.cover_i), via: "open library search" }
  }

  if (hints.googleVolumeId && /^[A-Za-z0-9_-]{1,200}$/.test(hints.googleVolumeId)) {
    const volume = await fetchJson(googleApi(`/${encodeURIComponent(hints.googleVolumeId)}`), deadline) as { volumeInfo?: { imageLinks?: unknown } } | null
    const url = googleCoverUrl(volume?.volumeInfo?.imageLinks)
    if (url) yield { source: "google", url, via: "google volume" }
  }

  const query = [`intitle:${hints.title.slice(0, 180)}`, hints.author && !/^unknown/i.test(hints.author) ? `inauthor:${hints.author.slice(0, 120)}` : ""].filter(Boolean).join(" ")
  const googleSearch = googleApi("")
  googleSearch.searchParams.set("q", query)
  googleSearch.searchParams.set("printType", "books")
  googleSearch.searchParams.set("maxResults", "8")
  const google = await fetchJson(googleSearch, deadline) as { items?: Array<{ volumeInfo?: { title?: unknown; authors?: unknown; imageLinks?: unknown } }> } | null
  for (const item of (google?.items ?? []).slice(0, 8)) {
    if (!sameBook(hints, { title: item.volumeInfo?.title, authors: item.volumeInfo?.authors })) continue
    const url = googleCoverUrl(item.volumeInfo?.imageLinks)
    if (url) yield { source: "google", url, via: "google search" }
  }

  if (known && !hints.preferKnown) yield known
}

/** Downloads a candidate just to check it is a genuine cover (nothing is kept), then returns its link. */
export async function resolveCover(hints: CoverHints, options: { deadlineMs?: number } = {}): Promise<ResolvedCover | null> {
  const deadline = Date.now() + (options.deadlineMs ?? 15_000)
  const tried = new Set<string>()
  for await (const candidate of coverCandidates(hints, deadline)) {
    if (Date.now() >= deadline) break
    if (tried.has(candidate.url)) continue
    tried.add(candidate.url)
    const raw = await downloadCoverImage(candidate.url, deadline)
    if (raw && await isGenuineCover(raw)) return candidate
  }
  return null
}

export type TitleCoverRow = {
  id: string
  title: string
  author: string | null
  isbn: string | null
  isbn_list?: unknown
  cover_image_url: string | null
  cover_source: CoverSource | null
  cover_checked_at?: string | null
}

export type EnsureOutcome =
  | { status: "kept"; reason: string }
  | { status: "linked"; source: ResolvedCover["source"]; via: string; url: string }
  | { status: "missing" }
  | { status: "failed"; error: string }

export function isbnsFor(row: Pick<TitleCoverRow, "isbn" | "isbn_list">) {
  const list = Array.isArray(row.isbn_list) ? row.isbn_list.filter((value): value is string => typeof value === "string") : []
  return [row.isbn, ...list]
}

async function currentCoverStillGenuine(url: string) {
  const raw = await downloadCoverImage(url)
  return Boolean(raw && await isGenuineCover(raw))
}

/**
 * Makes sure one title links a genuine cover. Bundled and staff-chosen covers are kept.
 * Other existing covers are kept unless `verify` is set and the link no longer serves a
 * real cover. When nothing genuine is found the title is left without a cover ("missing").
 */
export async function ensureTitleCover(admin: SupabaseClient, row: TitleCoverRow, options: { verify?: boolean; googleVolumeId?: string | null; knownUrl?: string | null; deadlineMs?: number; dryRun?: boolean } = {}): Promise<EnsureOutcome> {
  try {
    if (row.cover_image_url && bundledCoverPath.test(row.cover_image_url)) return { status: "kept", reason: "bundled" }
    if (row.cover_source === "manual" && row.cover_image_url) return { status: "kept", reason: "chosen by staff" }
    const current = row.cover_image_url ? safePublicImageUrl(row.cover_image_url) : null
    if (current && /^https:/.test(current) && (!options.verify || await currentCoverStillGenuine(current))) return { status: "kept", reason: options.verify ? "verified" : "linked" }

    const cover = await resolveCover({
      title: row.title,
      author: row.author,
      isbns: isbnsFor(row),
      googleVolumeId: options.googleVolumeId ?? null,
      knownUrl: options.knownUrl ?? null,
    }, { deadlineMs: options.deadlineMs })
    const now = new Date().toISOString()
    if (!cover) {
      if (!options.dryRun) await admin.from("titles").update({ cover_checked_at: now }).eq("id", row.id)
      return { status: "missing" }
    }
    if (!options.dryRun) {
      const { error } = await admin.from("titles")
        .update({ cover_image_url: cover.url, cover_source: cover.source, cover_checked_at: now, updated_at: now })
        .eq("id", row.id)
      if (error) throw new Error(`cover update failed: ${error.message}`)
    }
    return { status: "linked", source: cover.source, via: cover.via, url: cover.url }
  } catch (error) {
    return { status: "failed", error: error instanceof Error ? error.message : String(error) }
  }
}
