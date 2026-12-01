export function progressMeasure(entry: { progressMode: "pages" | "audiobook"; currentPage: number | null; totalPages: number | null; minutesListened: number | null; totalMinutes: number | null }) {
  return entry.progressMode === "audiobook"
    ? `${entry.minutesListened ?? 0} / ${entry.totalMinutes ?? 0} min`
    : `${entry.currentPage ?? 0} / ${entry.totalPages ?? 0} pages`
}
