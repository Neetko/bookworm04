import { describe, expect, it } from "vitest"
import { diaryNote } from "../../apps/start/src/features/diary/content"
import { parseDiaryNoteWrite } from "../../apps/start/src/features/diary/validation"

describe("diary rich-text notes", () => {
  it("keeps formatting but strips scripts and unsafe links", () => {
    const note = diaryNote("Great", '<p><strong>Great</strong> <a href="javascript:alert(1)">x</a><script>alert(1)</script><img src=x onerror=alert(1)></p>')
    expect(note.html).toContain("<strong>Great</strong>")
    expect(note.html).not.toMatch(/script|onerror|javascript:|<img/i)
    expect(note.text).toBe("Great")
  })

  it("derives text from HTML and clears empty notes", () => {
    expect(diaryNote("", "<ul><li>Chapter one</li></ul>").text).toBe("Chapter one")
    expect(diaryNote("", "<p></p>")).toEqual({ text: "", html: null })
  })

  it("falls back to escaped plain text", () => {
    expect(diaryNote("a < b", undefined).html).toBe("<p>a &lt; b</p>")
  })

  it("accepts optional noteHtml on note writes", () => {
    const entryId = "00000000-0000-4000-8000-000000000000"
    expect(parseDiaryNoteWrite({ entryId, noteText: "x", noteHtml: "<p>x</p>" })).not.toBeNull()
    expect(parseDiaryNoteWrite({ entryId, noteText: "x", noteHtml: "a".repeat(40_001) })).toBeNull()
  })
})
