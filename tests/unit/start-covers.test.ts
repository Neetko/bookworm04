import { afterEach, describe, expect, it, vi } from "vitest"
import sharp from "../../apps/start/node_modules/sharp"
import { coverCredit } from "../../apps/start/src/components/cover-credit"
import {
  cleanIsbn,
  coverCandidates,
  downloadCoverImage,
  isGenuineCover,
  resolveCover,
  sameBook,
} from "../../apps/start/src/server/covers.server"

async function coverJpeg(width = 300, height = 450) {
  // A noisy, book-shaped image (flat images are rejected as placeholders).
  const pixels = Buffer.alloc(width * height * 3)
  for (let i = 0; i < pixels.length; i += 1) pixels[i] = (i * 7919) % 251
  return sharp(pixels, { raw: { width, height, channels: 3 } }).jpeg().toBuffer()
}

function imageResponse(body: Buffer, type = "image/jpeg") {
  return new Response(new Uint8Array(body), { status: 200, headers: { "content-type": type, "content-length": String(body.byteLength) } })
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe("cover matching helpers", () => {
  it("matches the same book across subtitles, articles, accents and author spelling", () => {
    expect(sameBook({ title: "The Hobbit", author: "J.R.R. Tolkien" }, { title: "Hobbit: or There and Back Again", authors: ["J. R. R. Tolkien"] })).toBe(true)
    expect(sameBook({ title: "Tisuću žarkih sunaca", author: "Khaled Hosseini" }, { title: "Tisucu zarkih sunaca", authors: ["Khaled Hosseini"] })).toBe(true)
  })

  it("rejects a different book or a different author", () => {
    expect(sameBook({ title: "Dune", author: "Frank Herbert" }, { title: "Dune Messiah", authors: ["Frank Herbert"] })).toBe(true) // prefix of a series title is tolerated
    expect(sameBook({ title: "Dune", author: "Frank Herbert" }, { title: "Dunes of Arrakis", authors: ["Frank Herbert"] })).toBe(false)
    expect(sameBook({ title: "Dracula", author: "Bram Stoker" }, { title: "Dracula", authors: ["Someone Else"] })).toBe(false)
  })

  it("normalizes ISBNs and drops invalid ones", () => {
    expect(cleanIsbn("978-0-14-143984-6")).toBe("9780141439846")
    expect(cleanIsbn("0-19-421680-x")).toBe("019421680X")
    expect(cleanIsbn("12345")).toBeNull()
    expect(cleanIsbn(null)).toBeNull()
  })
})

describe("isGenuineCover", () => {
  it("accepts a real, book-shaped cover", async () => {
    expect(await isGenuineCover(await coverJpeg(800, 1200))).toBe(true)
  })

  it("rejects placeholders: tiny, blank, landscape, or not an image", async () => {
    const blank = await sharp({ create: { width: 300, height: 450, channels: 3, background: "#ffffff" } }).png().toBuffer()
    expect(await isGenuineCover(blank)).toBe(false)
    // Shaped like Google's "image not available" PNG: near-white with a little grey text.
    const placeholder = await sharp({ create: { width: 128, height: 170, channels: 3, background: "#f8f8f8" } })
      .composite([{ input: { create: { width: 90, height: 8, channels: 3, background: "#9a9a9a" } }, top: 80, left: 19 }])
      .png().toBuffer()
    expect(await isGenuineCover(placeholder)).toBe(false)
    expect(await isGenuineCover(await coverJpeg(40, 60))).toBe(false)
    expect(await isGenuineCover(await coverJpeg(600, 300))).toBe(false)
    expect(await isGenuineCover(Buffer.from("<html>not an image</html>".repeat(50)))).toBe(false)
  })
})

describe("coverCredit", () => {
  it("credits Google Books with a link to the book's page and Open Library with a courtesy link", () => {
    expect(coverCredit("https://books.google.com/books/content?id=abc_123&printsec=frontcover&img=1&zoom=1")).toEqual({ label: "Google Books", href: "https://books.google.com/books?id=abc_123" })
    expect(coverCredit("https://covers.openlibrary.org/b/id/42-L.jpg")).toEqual({ label: "Open Library", href: "https://openlibrary.org/" })
    expect(coverCredit("/demo-covers/dracula.webp")).toBeNull()
    expect(coverCredit(null)).toBeNull()
  })
})

describe("downloadCoverImage", () => {
  it("follows redirects only between allowed cover hosts", async () => {
    const jpeg = await coverJpeg()
    const fetchMock = vi.fn(async (input: URL | string) => {
      const url = String(input)
      if (url.startsWith("https://covers.openlibrary.org/")) return new Response(null, { status: 302, headers: { location: "https://ia800100.us.archive.org/view_archive.php?x=1" } })
      if (url.startsWith("https://ia800100.us.archive.org/")) return imageResponse(jpeg)
      throw new Error(`unexpected ${url}`)
    })
    vi.stubGlobal("fetch", fetchMock)
    expect((await downloadCoverImage("https://covers.openlibrary.org/b/id/1-L.jpg"))?.equals(jpeg)).toBe(true)
  })

  it("refuses disallowed hosts, http, and redirects that leave the allowlist", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest/meta-data" } }))
    vi.stubGlobal("fetch", fetchMock)
    expect(await downloadCoverImage("https://covers.openlibrary.org/b/id/1-L.jpg")).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(await downloadCoverImage("https://evil.example/cover.jpg")).toBeNull()
    expect(await downloadCoverImage("http://covers.openlibrary.org/b/id/1-L.jpg")).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it("refuses non-image responses", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200, headers: { "content-type": "text/html" } })))
    expect(await downloadCoverImage("https://books.google.com/books/content?id=x")).toBeNull()
  })
})

describe("coverCandidates and resolveCover", () => {
  it("tries Open Library (ISBN, then search) before Google, keeping an ingest thumbnail last, and links by cover ID", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => {
      const url = String(input)
      if (url === "https://openlibrary.org/isbn/9780141439846.json") return Response.json({ covers: [-1, 77] })
      if (url.startsWith("https://openlibrary.org/search.json")) return Response.json({ docs: [{ title: "Dracula", author_name: ["Bram Stoker"], cover_i: 42 }, { title: "Other", author_name: ["X"], cover_i: 7 }] })
      if (url.startsWith("https://www.googleapis.com/books/v1/volumes/vol1")) return Response.json({ volumeInfo: { imageLinks: { thumbnail: "http://books.google.com/books/content?id=vol1&zoom=1&edge=curl" } } })
      if (url.startsWith("https://www.googleapis.com/books/v1/volumes?")) return Response.json({ error: { code: 429 } }, { status: 429 })
      throw new Error(`unexpected ${url}`)
    }))
    const seen = []
    for await (const candidate of coverCandidates({ title: "Dracula", author: "Bram Stoker", isbns: ["978-0141439846", "bad"], googleVolumeId: "vol1", knownUrl: "https://books.google.com/books/content?id=known&zoom=1" })) seen.push(candidate.url)
    expect(seen).toEqual([
      "https://covers.openlibrary.org/b/id/77-L.jpg",
      "https://covers.openlibrary.org/b/id/42-L.jpg",
      "https://books.google.com/books/content?id=vol1&zoom=1",
      "https://books.google.com/books/content?id=known&zoom=1",
    ])
  })

  it("puts a title's existing cover first when preferKnown is set", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })))
    const iterator = coverCandidates({ title: "Dracula", knownUrl: "https://covers.openlibrary.org/b/id/9-L.jpg", preferKnown: true })
    expect((await iterator.next()).value?.url).toBe("https://covers.openlibrary.org/b/id/9-L.jpg")
  })

  it("returns nothing, rather than an invented cover, when no source has a genuine one", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("network down") }))
    expect(await resolveCover({ title: "Kapija pobede", author: "Erich Maria Remarque", isbns: ["9788610000000"] })).toBeNull()
  })

  it("links the first candidate that serves a genuine image, skipping placeholders", async () => {
    const jpeg = await coverJpeg()
    const blank = await sharp({ create: { width: 300, height: 450, channels: 3, background: "#ffffff" } }).png().toBuffer()
    vi.stubGlobal("fetch", vi.fn(async (input: URL | string) => {
      const url = String(input)
      if (url.startsWith("https://openlibrary.org/isbn/")) return Response.json({ covers: [4] })
      if (url.includes("/b/id/4-L.jpg")) return imageResponse(blank, "image/png")
      if (url.startsWith("https://openlibrary.org/search.json")) return Response.json({ docs: [{ title: "Dune", author_name: ["Frank Herbert"], cover_i: 5 }] })
      if (url.includes("/b/id/5-L.jpg")) return imageResponse(jpeg)
      throw new Error(`unexpected ${url}`)
    }))
    const cover = await resolveCover({ title: "Dune", author: "Frank Herbert", isbns: ["9780441013593"] })
    expect(cover).toEqual({ source: "openlibrary", via: "open library search", url: "https://covers.openlibrary.org/b/id/5-L.jpg" })
  })
})
