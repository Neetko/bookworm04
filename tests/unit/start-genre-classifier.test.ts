import { describe, expect, it } from "vitest"
import { classifyGenres } from "../../apps/start/src/features/titles/genre-classifier"

// Fixtures are trimmed from real Google Books volume and Open Library search responses.
describe("classifyGenres", () => {
  it("reads BISAC paths from Google Books and ignores minor categories", () => {
    expect(classifyGenres({
      categories: [
        "Fiction / Thrillers / Crime", "Fiction / Crime", "Fiction / Romance / Suspense", "Fiction / Thrillers / Psychological",
        "Fiction / Media Tie-In", "Fiction / Family Life / Marriage & Divorce", "Fiction / General",
        "Fiction / Mystery & Detective / General", "Fiction / Thrillers / Suspense",
      ],
      ddc: ["[Fic]", "813.6"],
    })).toEqual(["MYSTERY"])
  })

  it("combines Google categories with Open Library subjects", () => {
    expect(classifyGenres({
      categories: ["Fiction / Fantasy / Epic", "Fiction / Fantasy / Dark Fantasy", "Fiction / Action & Adventure"],
      subjects: ["The Kingkiller Chronicle", "Magicians", "Fairies", "Fiction", "Fantasy", "Epic Fantasy", "Paranormal Fiction", "Wizards", "Magic"],
      lcc: ["PS-3618.00000000.O8685"],
    })).toEqual(["FANTASY"])
  })

  it("scores noisy subject lists relative to their strongest genre", () => {
    // "Science fiction, fantasy, horror" is a combined heading and says nothing about this work.
    expect(classifyGenres({
      subjects: ["Fantasy", "hobbits", "wizards", "dwarves", "Fantasy fiction", "Juvenile fiction", "Magic in fiction", "Magic", "Quests (Expeditions)", "Dragons in fiction", "Science fiction, fantasy, horror", "Fiction, fantasy, general"],
      lcc: ["PZ-0007.00000000.T5744Ho 2012"],
      ddc: ["823", "813"],
    })).toEqual(["FANTASY"])
    expect(classifyGenres({
      subjects: ["Fiction", "Science fiction", "Science-fiction", "Fiction, science fiction, general", "American Science fiction", "Fantasy fiction", "nyt:mass-market-monthly=2021-11-07", "award:hugo_award=1966"],
    })).toEqual(["SCI-FI"])
  })

  it("keeps a strong second genre", () => {
    expect(classifyGenres({
      subjects: ["Fiction, horror", "Horror stories", "Horror tales", "Science fiction", "English Science fiction", "Classic science fiction", "Horror fiction"],
    })).toEqual(["HORROR", "SCI-FI"])
  })

  it("tags non-fiction from library classifications, and fiction never as non-fiction", () => {
    expect(classifyGenres({ categories: ["History / World", "Science / Life Sciences / Evolution"], lcc: ["CB-0113.00000000.H4"], ddc: ["909"] })).toEqual(["NON-FICTION"])
    expect(classifyGenres({ categories: ["True Crime / Murder / General"], lcc: ["HV-6533"], ddc: ["364.1523"] })).toEqual(["NON-FICTION", "MYSTERY"])
    // A novel whose stray Dewey entry (428, an English-learner edition) looks like non-fiction.
    expect(classifyGenres({ subjects: ["Fiction", "Families", "Taliban"], lcc: ["PS-3608.00000000.O832 T46 2008"], ddc: ["428", "813.6"] })).toEqual([])
  })

  it("uses the description only to support other evidence", () => {
    expect(classifyGenres({ description: "A murder in a small town. The detective must solve the crime." })).toEqual([])
    expect(classifyGenres({ categories: ["Fiction / Psychological", "Fiction / Crime"], lcc: ["PR-6107.00000000.O4T8 2024"], ddc: ["823.92"] })).toEqual(["MYSTERY"])
  })

  it("returns nothing when there is no metadata", () => {
    expect(classifyGenres({})).toEqual([])
    expect(classifyGenres({ categories: [], subjects: [], lcc: [], ddc: [], description: null })).toEqual([])
  })
})
