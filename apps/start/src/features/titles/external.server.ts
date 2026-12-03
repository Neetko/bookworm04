import { createAdminSupabaseClient } from "../../server/supabase-admin.server"
import { readBoundedJson } from "../../server/bounded-json.server"
import { ensureTitleCover, googleCoverUrl } from "../../server/covers.server"
import { safePublicImageUrl } from "../../server/images.server"
import { createRequestSupabaseClient } from "../../server/supabase.server"
import { GENRES, normalizeGenres, type CatalogSearch, type Genre } from "./catalog"
import { earliestYear, firstPublishYearsByIsbn, lookupOpenLibraryWork, type OpenLibraryWork } from "./first-publish-year.server"
import { classifyGenres } from "./genre-classifier"

type GoogleVolume = {
  id?: unknown
  volumeInfo?: {
    title?: unknown
    authors?: unknown
    description?: unknown
    publishedDate?: unknown
    imageLinks?: { thumbnail?: unknown; smallThumbnail?: unknown }
    industryIdentifiers?: unknown
    categories?: unknown
  }
}

type GoogleList = { items?: unknown }

export type ExternalCatalogTitle = {
  volumeId: string
  title: string
  author: string
  description: string | null
  coverUrl: string | null
  year: number | null
  localTitleId: string | null
}

export type ExternalSearchStatus = "idle" | "query-required" | "signed-out" | "unavailable" | "ok"

const volumeIdPattern = /^[A-Za-z0-9_-]{1,200}$/
const MAX_INGESTS_PER_HOUR = 10
const json = (body: unknown, status = 200) => Response.json(body, { status })
const cleanText = (value: unknown, max: number) => typeof value === "string" ? value.replace(/\0/g, "").trim().slice(0, max) : ""

function parseYear(value: unknown) {
  if (typeof value !== "string") return null
  const match = /^(\d{4})/.exec(value)
  const year = match ? Number(match[1]) : NaN
  return Number.isInteger(year) && year >= 1000 && year <= new Date().getUTCFullYear() + 5 ? year : null
}

function parseIsbn(value: unknown) {
  if (!Array.isArray(value)) return null
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || !("identifier" in entry)) continue
    const isbn = cleanText(entry.identifier, 32).replace(/[\s-]/g, "")
    if (/^(?:\d{13}|\d{9}[\dXx])$/.test(isbn)) return isbn
  }
  return null
}

type ParsedExternalTitle = Omit<ExternalCatalogTitle, "localTitleId"> & { isbn: string | null }

function toExternalTitle(raw: unknown): ParsedExternalTitle | null {
  if (!raw || typeof raw !== "object") return null
  const item = raw as GoogleVolume
  const volumeId = cleanText(item.id, 200)
  const title = cleanText(item.volumeInfo?.title, 300)
  if (!volumeIdPattern.test(volumeId) || !title) return null
  const authors = Array.isArray(item.volumeInfo?.authors) ? item.volumeInfo.authors : []
  const author = cleanText(authors[0], 300) || "Unknown author"
  const rawCover = cleanText(item.volumeInfo?.imageLinks?.thumbnail ?? item.volumeInfo?.imageLinks?.smallThumbnail, 2_000).replace(/^http:/, "https:")
  return {
    volumeId,
    title,
    author,
    description: cleanText(item.volumeInfo?.description, 20_000) || null,
    coverUrl: safePublicImageUrl(rawCover),
    year: parseYear(item.volumeInfo?.publishedDate),
    isbn: parseIsbn(item.volumeInfo?.industryIdentifiers),
  }
}

async function fetchGoogleJson(url: URL): Promise<unknown | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 7_000)
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: controller.signal,
    })
    if (!response.ok) return null
    const stated = Number(response.headers.get("content-length"))
    if (Number.isFinite(stated) && stated > 1_500_000) return null
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength > 1_500_000) return null
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

function googleUrl(path = "") {
  const url = new URL(`https://www.googleapis.com/books/v1/volumes${path}`)
  const apiKey = process.env.GOOGLE_BOOKS_API_KEY
  if (apiKey) url.searchParams.set("key", apiKey)
  return url
}

async function authenticatedProfile() {
  const supabase = createRequestSupabaseClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from("user_profiles").select("id").eq("auth_user_id", user.id).maybeSingle()
  return profile?.id ? { supabase, profileId: profile.id as string } : null
}

export async function searchExternalCatalog(input: CatalogSearch): Promise<{ status: ExternalSearchStatus; titles: ExternalCatalogTitle[] }> {
  if (!input.includeExternal) return { status: "idle", titles: [] }
  const query = [input.title || input.q ? `intitle:${input.title || input.q}` : "", input.author ? `inauthor:${input.author}` : ""].filter(Boolean).join(" ")
  if (!query) return { status: "query-required", titles: [] }
  const identity = await authenticatedProfile()
  if (!identity) return { status: "signed-out", titles: [] }
  const url = googleUrl()
  url.searchParams.set("q", query.slice(0, 220))
  url.searchParams.set("printType", "books")
  url.searchParams.set("orderBy", "relevance")
  url.searchParams.set("maxResults", "12")
  const payload = await fetchGoogleJson(url) as GoogleList | null
  if (!payload || typeof payload !== "object") return { status: "unavailable", titles: [] }
  const items = Array.isArray(payload.items) ? payload.items : []
  const unique = new Map<string, ParsedExternalTitle>()
  for (const item of items) {
    const parsed = toExternalTitle(item)
    if (parsed && !unique.has(parsed.volumeId)) unique.set(parsed.volumeId, parsed)
  }
  const parsed = [...unique.values()].slice(0, 12)
  // Google gives the edition year; prefer the work's first publication year from Open Library.
  const firstYears = await firstPublishYearsByIsbn(parsed.flatMap((title) => title.isbn ? [title.isbn] : []))
  const titles = parsed.map(({ isbn, ...title }) => ({ ...title, year: earliestYear(title.year, isbn ? firstYears.get(isbn.toUpperCase()) : null) }))
  const admin = createAdminSupabaseClient()
  const mapped = new Map<string, string>()
  if (admin && titles.length) {
    const { data } = await admin.from("title_sources").select("external_id,title_id").eq("source", "google").in("external_id", titles.map((title) => title.volumeId))
    for (const row of data ?? []) mapped.set(row.external_id, row.title_id)
  }
  return { status: "ok", titles: titles.map((title) => ({ ...title, localTitleId: mapped.get(title.volumeId) ?? null })) }
}

async function fetchGoogleVolume(volumeId: string) {
  const payload = await fetchGoogleJson(googleUrl(`/${encodeURIComponent(volumeId)}`))
  if (!payload || typeof payload !== "object") return null
  const title = toExternalTitle(payload)
  if (!title || title.volumeId !== volumeId) return null
  const info = (payload as GoogleVolume).volumeInfo
  // Only the per-volume endpoint carries full BISAC paths ("Fiction / Thrillers / Crime");
  // search results collapse them to "Fiction".
  const categories = Array.isArray(info?.categories) ? info.categories.map((category) => cleanText(category, 200)).filter(Boolean).slice(0, 30) : []
  return { ...title, categories, bestCoverUrl: googleCoverUrl(info?.imageLinks) }
}

type VerifiedVolume = NonNullable<Awaited<ReturnType<typeof fetchGoogleVolume>>>

const suggestGenres = (volume: VerifiedVolume, work: OpenLibraryWork | null) =>
  classifyGenres({ categories: volume.categories, description: volume.description, subjects: work?.subjects, lcc: work?.lcc, ddc: work?.ddc })

/** Suggested genres for the ingest dialog, from the same Google + Open Library metadata ingest uses. */
export async function handleExternalGenreSuggestion(request: Request) {
  const noStore = { "Cache-Control": "private, no-store, max-age=0" }
  const identity = await authenticatedProfile()
  if (!identity) return Response.json({ error: "Sign in required" }, { status: 401, headers: noStore })
  const volumeId = cleanText(new URL(request.url).searchParams.get("volumeId"), 200)
  if (!volumeIdPattern.test(volumeId)) return Response.json({ error: "Invalid volume" }, { status: 400, headers: noStore })
  const volume = await fetchGoogleVolume(volumeId)
  if (!volume) return Response.json({ genres: [] }, { headers: noStore })
  return Response.json({ genres: suggestGenres(volume, await lookupOpenLibraryWork(volume)) }, { headers: { "Cache-Control": "private, max-age=3600" } })
}

export async function handleExternalCatalogIngest(request: Request) {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405)
  const identity = await authenticatedProfile()
  if (!identity) return json({ error: "Sign in required" }, 401)
  const body = await readBoundedJson(request, 8_000)
  if (!body.ok) return json({ error: body.error }, body.status)
  const source = body.value && typeof body.value === "object" && !Array.isArray(body.value) ? body.value as Record<string, unknown> : {}
  const volumeId = cleanText(source.volumeId, 200)
  const genres = normalizeGenres(Array.isArray(source.genres) ? source.genres.join(",") : "")
  if (!volumeIdPattern.test(volumeId) || genres.length < 1 || genres.length > GENRES.length) return json({ error: "Choose at least one valid genre" }, 400)
  const admin = createAdminSupabaseClient()
  if (!admin) return json({ error: "Catalog service is not configured" }, 503)
  // Each submission can create a public catalog row with the service role, so
  // cap submissions per account before any Google fetch or database write.
  const since = new Date(Date.now() - 60 * 60 * 1000).toISOString()
  const { count: recentSubmissions, error: quotaError } = await admin.from("suggestions")
    .select("id", { count: "exact", head: true })
    .eq("suggested_by_profile_id", identity.profileId)
    .gte("created_at", since)
  if (quotaError) return json({ error: "Could not check submission limit" }, 500)
  if ((recentSubmissions ?? 0) >= MAX_INGESTS_PER_HOUR) return json({ error: "Submission limit reached. Try again later." }, 429)
  const volume = await fetchGoogleVolume(volumeId)
  if (!volume) return json({ error: "Could not verify that Google Books title" }, 502)
  // One Open Library request gives both the work's first year and its genre evidence; it runs
  // while the catalog lookups below are in flight. Failures resolve to null, never throw.
  const workLookup = lookupOpenLibraryWork(volume)

  const { data: existingSource } = await admin.from("title_sources").select("title_id").eq("source", "google").eq("external_id", volumeId).maybeSingle()
  let titleId = existingSource?.title_id as string | undefined
  let insertedTitleId: string | null = null
  if (!titleId) {
    const { data: duplicate } = await admin.from("titles").select("id").eq("title", volume.title).eq("author", volume.author).order("created_at", { ascending: true }).limit(1).maybeSingle()
    titleId = duplicate?.id as string | undefined
  }
  if (!titleId) {
    const firstYear = (await workLookup)?.firstYear
    const { data, error } = await admin.from("titles").insert({ title: volume.title, author: volume.author, description: volume.description, cover_image_url: volume.coverUrl, published_year: earliestYear(volume.year, firstYear), isbn: volume.isbn }).select("id").single()
    if (error || !data?.id) return json({ error: "Could not create catalog title" }, 500)
    titleId = data.id
    insertedTitleId = data.id
  }

  const { error: mappingError } = await admin.from("title_sources").upsert({ source: "google", external_id: volumeId, title_id: titleId }, { onConflict: "source,external_id", ignoreDuplicates: true })
  if (mappingError) return json({ error: "Could not save title source" }, 500)
  const { data: canonicalSource } = await admin.from("title_sources").select("title_id").eq("source", "google").eq("external_id", volumeId).single()
  const canonicalTitleId = canonicalSource?.title_id as string | undefined
  if (!canonicalTitleId) return json({ error: "Could not confirm title source" }, 500)
  if (insertedTitleId && canonicalTitleId !== insertedTitleId) await admin.from("titles").delete().eq("id", insertedTitleId)
  titleId = canonicalTitleId

  // Link a genuine cover before the title appears in the catalog: Open Library first,
  // then Google Books, with this volume's own cover as the last candidate. Titles that
  // already link a cover return immediately.
  const { data: coverRow } = await admin.from("titles").select("id,title,author,isbn,isbn_list,cover_image_url,cover_source").eq("id", titleId).maybeSingle()
  if (coverRow) {
    const outcome = await ensureTitleCover(admin, coverRow, { knownUrl: volume.bestCoverUrl ?? volume.coverUrl, deadlineMs: 10_000 })
    if (outcome.status === "failed") console.error("Cover pipeline failed for ingested title", titleId, outcome.error)
  }

  // The title is public as soon as it is ingested, so it must be filterable and show genre
  // dots right away. Seed the submitter's canonical genres onto a genre-less title only;
  // moderator approval still replaces them, and approved genres are never overwritten here.
  const { error: genreError } = await admin.from("titles").update({ genre: genres }).eq("id", titleId).or("genre.is.null,genre.eq.{}")
  if (genreError) console.error("Could not seed genres for ingested title", titleId, genreError.message)

  const { data: existingSuggestion } = await identity.supabase.from("suggestions").select("id,status").eq("title_id", titleId).eq("suggested_by_profile_id", identity.profileId).eq("status", "pending").limit(1).maybeSingle()
  if (!existingSuggestion) {
    const algorithmGenres = suggestGenres(volume, await workLookup)
    const { error } = await identity.supabase.from("suggestions").insert({ title_id: titleId, suggested_by_profile_id: identity.profileId, suggested_genres: genres as Genre[], algorithm_suggested_genres: algorithmGenres.length ? algorithmGenres : null })
    if (error) return json({ error: "Could not submit the title for review" }, 500)
  }
  return json({ titleId, pendingReview: true })
}
