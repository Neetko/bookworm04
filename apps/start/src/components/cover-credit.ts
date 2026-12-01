/** Where a linked cover came from. Google Books requires attribution and a link to the book's Google Books page. */
export function coverCredit(raw: string | null | undefined): { label: string; href: string } | null {
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.hostname === "covers.openlibrary.org") return { label: "Open Library", href: "https://openlibrary.org/" }
    const id = url.searchParams.get("id")
    if ((url.hostname === "books.google.com" || url.hostname === "books.googleusercontent.com") && id && /^[A-Za-z0-9_-]{1,200}$/.test(id)) {
      return { label: "Google Books", href: `https://books.google.com/books?id=${encodeURIComponent(id)}` }
    }
  } catch {
    return null
  }
  return null
}
