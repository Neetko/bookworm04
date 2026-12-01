/**
 * Cover audit + backfill: links a genuine published cover to every catalog title that lacks
 * one (see src/server/covers.server.ts for the sources and why covers are linked, not copied).
 *
 *   pnpm covers:backfill                 # dry run: re-check every linked cover, report changes
 *   pnpm covers:backfill --write         # apply
 *   pnpm covers:backfill --no-verify     # skip re-checking covers that are already linked
 *   ... --limit 20
 *
 * Titles reported as "MISSING" have no genuine cover at any source; they need a staff-chosen cover.
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY. Refuses a
 * non-local Supabase unless --remote is passed, so hosted data is only touched deliberately.
 */
import { createClient } from "@supabase/supabase-js"
import { config } from "dotenv"
import { ensureTitleCover, type TitleCoverRow } from "../src/server/covers.server.ts"

config({ path: new URL("../../../.env.local", import.meta.url).pathname, quiet: true })

const args = process.argv.slice(2)
const flag = (name: string) => args.includes(name)
const write = flag("--write")
const limitIndex = args.indexOf("--limit")
const limit = limitIndex >= 0 ? Number(args[limitIndex + 1]) : Infinity

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) throw new Error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY")
process.env.SUPABASE_URL = url
const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname)
if (!local && !flag("--remote")) {
  console.error(`Refusing to run against ${new URL(url).host}. Pass --remote to target hosted Supabase on purpose.`)
  process.exit(1)
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const rows: TitleCoverRow[] = []
for (let from = 0; ; from += 500) {
  const { data, error } = await admin.from("titles")
    .select("id,title,author,isbn,isbn_list,cover_image_url,cover_source,cover_checked_at")
    .order("created_at", { ascending: true })
    .range(from, from + 499)
  if (error) throw new Error(`Could not read titles: ${error.message}`)
  rows.push(...(data as TitleCoverRow[]))
  if (!data || data.length < 500) break
}

const googleIds = new Map<string, string>()
{
  const { data } = await admin.from("title_sources").select("title_id,external_id").eq("source", "google")
  for (const row of data ?? []) googleIds.set(row.title_id, row.external_id)
}

console.log(`${rows.length} title(s) on ${new URL(url).host}${write ? "" : " (dry run; pass --write to apply)"}\n`)
const tally = new Map<string, number>()
let processed = 0
for (const row of rows) {
  if (processed >= limit) break
  const outcome = await ensureTitleCover(admin, row, {
    dryRun: !write,
    verify: !flag("--no-verify"),
    googleVolumeId: googleIds.get(row.id) ?? null,
  })
  const label = outcome.status === "linked" ? `${write ? "linked" : "would link"} ${outcome.source} (${outcome.via})` : outcome.status === "kept" ? `kept: ${outcome.reason}` : outcome.status === "failed" ? `FAILED: ${outcome.error}` : "MISSING: no genuine cover found"
  const bucket = outcome.status === "linked" ? outcome.source : outcome.status
  tally.set(bucket, (tally.get(bucket) ?? 0) + 1)
  if (outcome.status !== "kept") {
    processed += 1
    console.log(`${label.padEnd(48)} ${row.title} — ${row.author ?? "?"}`)
    await new Promise((resolve) => setTimeout(resolve, 300)) // stay polite to Open Library / Google
  }
}

console.log(`\nSummary: ${[...tally].map(([k, v]) => `${k}=${v}`).join("  ") || "nothing to do"}`)
const { count } = await admin.from("titles").select("id", { count: "exact", head: true }).is("cover_image_url", null)
console.log(`Titles with no cover URL now: ${count ?? "?"}`)
process.exit([...tally.keys()].includes("failed") ? 1 : 0)
