# Cover sources and their terms

Researched 1 December 2026. Not legal advice. Re-check the linked terms before adding a source.

Bookworm shows **genuine published covers only**. Covers are never generated or drawn. A title with no genuine cover at any source shows a plain "No cover available" placeholder. `pnpm covers:backfill` lists it as `MISSING`, so staff can supply one.

## Sources in use

| Source | How Bookworm uses it | Terms that matter |
| --- | --- | --- |
| **Open Library** (first) | Links `covers.openlibrary.org/b/id/<coverId>-L.jpg`. It finds the cover ID from the edition record (`/isbn/<isbn>.json`) or a title/author search. | The Covers API "is intended for displaying covers on public facing websites and not for bulk download"; "please use a src URL that points to covers.openlibrary.org". Lookups by ISBN are limited to 100 per IP every 5 minutes; cover-ID links are not. A "courtesy link back to Open Library is appreciated" (shown on the title page). [Covers API](https://openlibrary.org/dev/docs/api/covers) |
| **Google Books** (second) | Links the `books.google.com` cover from the API's `imageLinks`. | Google APIs Terms §5(e): do not "create permanent copies of such content, or keep cached copies longer than permitted by the cache header", so covers are **linked, not copied**. Branding: "Google attribution is required" and each result needs "a prominent link to … the Google Books page for that book". Bookworm shows "External results powered by Google Books", a "View on Google Books" link on each external result, and "Cover from Google Books" with that link on the title page. [Books terms](https://developers.google.com/books/terms), [branding](https://developers.google.com/books/branding), [Google APIs Terms](https://developers.google.com/terms) |

The pipeline downloads each candidate once, only to check that it is a real cover and not a blank or "image not available" placeholder. It keeps nothing. The 30 bundled covers in `apps/start/public/demo-covers` are a fixed local-demo fixture taken from pinned Open Library records, and they are not used in production.

### Google Books API key

`GOOGLE_BOOKS_API_KEY` is set in local `.env.local`, and it worked on 1 December. Without a key, Google's shared anonymous quota returned HTTP 429. Check that the key is also set on Vercel: Project → Settings → Environment Variables, for Production. To create one:

1. In Google Cloud Console, create or choose a project, then go to **APIs & Services → Library → Books API → Enable**.
2. Go to **APIs & Services → Credentials → Create credentials → API key**.
3. Restrict the key to the **Books API**. A server-side key has no HTTP referrer, so use an API restriction rather than a website restriction.
4. Add it as `GOOGLE_BOOKS_API_KEY` on Vercel (Production) and redeploy.

The default quota is about 1,000 requests a day per project. You can request more under **APIs & Services → Books API → Quotas**.

## Amazon: not used

- Product data, images included, is only available to approved **Amazon Associates** through Amazon's API. PA-API 5 now redirects to a deprecation notice, and the replacement is the **Creators API**. [Requirements](https://affiliate-program.amazon.com/help/node/topic/GVJ2BJP35457CLML), [deprecation](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/paapiv5-deprecation)
- The licence requires the app to send users and sales to Amazon. Image content may not be stored or cached. Only a link may be kept, for up to 24 hours, so every cover would need re-fetching daily. The Associates disclosure ("As an Amazon Associate I earn from qualifying purchases") is required. [Program policies](https://affiliate-program.amazon.com/help/operating/policies)
- Looking up images by ISBN on amazon.com without the API (scraping, or guessing image URLs) breaks Amazon's Conditions of Use. Bookworm should not do this.
- It is only viable if Bookworm turns its existing "Shop → Amazon" buttons into Associates links, gets approved, and accepts 24-hour image links. Associates accounts also have to make qualifying sales to stay open; confirm the current threshold on the Associates site.

## Other policy-clean options for titles still missing a cover

1. **A staff-chosen cover** (`cover_source = 'manual'`). Port the cover-choice step from the old suggest-metadata review: staff pick from Open Library and Google candidates for linked editions or works, or paste a link from an allowed source.
2. **Add the cover to Open Library, then link it.** Open Library accepts cover uploads for editions from signed-in users. A staff member who has a photo of the physical book, or a publisher press image, can add it there. Bookworm then links it like any other Open Library cover, and every Open Library user benefits.
3. **Search wider before giving up**: try every ISBN in `isbn_list`, plus the original-language work for translations. A translated edition such as *Kapija pobede* often has no cover anywhere, but the work does. Whether to show the original edition's cover is a product decision.
4. **Publisher APIs**, such as the [Penguin Random House developer API](https://developer.penguinrandomhouse.com/), cover that publisher's own titles. Check each programme's display terms.
5. **Wikimedia Commons** has public-domain first-edition covers for classics. Use them only when the file's page states a free licence or public-domain status, and follow its attribution requirements.
6. **Paid, licensed metadata** (Syndetics Unbound, Baker & Taylor Content Café, Bowker, ISBNdb). These cover far more titles, including regional editions, under an explicit display licence. This is the reliable route if catalogue growth makes missing covers common.
