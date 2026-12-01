/**
 * Replace edition years with the work's first publication year (Open Library), keeping whichever is earlier.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm exec tsx apps/start/scripts/backfill-first-publish-year.mts          # dry run
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm exec tsx apps/start/scripts/backfill-first-publish-year.mts --write  # apply
 */
import { earliestYear, lookupFirstPublishYear } from "../src/features/titles/first-publish-year.server.ts"

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.VITE_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
const write = process.argv.includes("--write")
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" }

type Row = { id: string; title: string; author: string; isbn: string | null; published_year: number | null }

async function titles(): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += 500) {
    const response = await fetch(`${url}/rest/v1/titles?select=id,title,author,isbn,published_year&order=created_at.asc`, { headers: { ...headers, Range: `${from}-${from + 499}` } })
    if (!response.ok) throw new Error(`Could not read titles: ${response.status} ${await response.text()}`)
    const page = await response.json() as Row[]
    rows.push(...page)
    if (page.length < 500) return rows
  }
}

let changed = 0
for (const row of await titles()) {
  const first = await lookupFirstPublishYear(row)
  const next = earliestYear(row.published_year, first)
  if (next === null || next === row.published_year) continue
  changed += 1
  console.log(`${row.published_year ?? "—"} → ${next}  ${row.title} — ${row.author}`)
  if (!write) continue
  const response = await fetch(`${url}/rest/v1/titles?id=eq.${row.id}`, { method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify({ published_year: next }) })
  if (!response.ok) throw new Error(`Could not update ${row.id}: ${response.status}`)
  await new Promise((resolve) => setTimeout(resolve, 250)) // stay polite to Open Library
}
console.log(`${changed} title(s) ${write ? "updated" : "would change (dry run; pass --write to apply)"}.`)
