// Authenticated boundary checks against a locally running TanStack Start build.
// LOCAL ONLY: refuses non-local Supabase; creates and deletes throwaway users.
// Usage: load the local Supabase env, run the built server on :3101, then `pnpm smoke:boundaries`.
import { createRequire } from "node:module"
import assert from "node:assert/strict"


const require = createRequire(import.meta.url)
const { createClient } = require("@supabase/supabase-js")
const { createServerClient } = require("@supabase/ssr")

const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const APP = process.env.START_URL ?? "http://localhost:3101"
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(SUPA)) throw new Error("Refusing to run against a non-local Supabase")

const admin = createClient(SUPA, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })
const DEMO = { email: "demo@bookworm.test", password: "BookwormDemo!2026" }
const results = []
async function check(name, fn) {
  try { await fn(); results.push(["PASS", name]) } catch (error) { results.push(["FAIL", name, error.message]) }
}

async function sessionCookie({ email, password }) {
  const jar = new Map()
  const client = createServerClient(SUPA, ANON, {
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach(({ name, value }) => jar.set(name, value)) },
  })
  const { error } = await client.auth.signInWithPassword({ email, password })
  if (error) throw error
  return [...jar].map(([name, value]) => `${name}=${value}`).join("; ")
}

async function call(cookie, path, { method = "POST", body, origin = APP, headers = {} } = {}) {
  const response = await fetch(new URL(path, APP), {
    method,
    redirect: "manual",
    headers: { ...(cookie ? { cookie } : {}), ...(origin ? { Origin: origin } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  })
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: response.status, json, text }
}

const stamp = Date.now()
const throwaway = []
async function makeUser(label) {
  const email = `audit-${label}-${stamp}@bookworm.test`
  const password = `Audit!${stamp}x`
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
  if (error) throw error
  throwaway.push(data.user.id)
  const cookie = await sessionCookie({ email, password })
  const onboard = await call(cookie, "/api/onboarding/complete", { body: { username: `audit_${label}_${stamp}`, favoriteGenres: ["FANTASY"] } })
  assert.ok(onboard.status < 300, `onboarding ${label} -> ${onboard.status} ${onboard.text}`)
  const { data: profile } = await admin.from("user_profiles").select("id,username").eq("auth_user_id", data.user.id).single()
  return { cookie, authId: data.user.id, profileId: profile.id, username: profile.username }
}

try {
  const demoCookie = await sessionCookie(DEMO)
  const { data: demoProfile } = await admin.from("user_profiles").select("id,username").eq("username", "Demo Reader").single()
  const b = await makeUser("b")
  const c = await makeUser("c")

  if (process.env.BOOKWORM_LOCAL_PASSWORD_AUTH !== "1") {
    await check("local password sign-in is off unless explicitly enabled (404)", async () => {
      const r = await fetch(new URL("/api/auth/password", APP), { method: "POST", redirect: "manual", headers: { Origin: APP, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ mode: "signin", email: DEMO.email, password: DEMO.password }) })
      assert.equal(r.status, 404)
      assert.equal(r.headers.get("set-cookie"), null)
    })
  }

  await check("signed-out message write is rejected (401)", async () => {
    const r = await call(null, "/api/messages", { body: { title: "x", recipient: b.username, body: "x" } })
    assert.equal(r.status, 401)
  })
  await check("cross-origin write with a valid session is rejected (403)", async () => {
    const r = await call(demoCookie, "/api/messages", { origin: "https://evil.example", body: { title: "x", recipient: b.username, body: "x" } })
    assert.equal(r.status, 403)
  })
  await check("oversized JSON body is rejected (413)", async () => {
    const r = await call(demoCookie, "/api/profile", { method: "PATCH", body: JSON.stringify({ username: "a".repeat(20_000), bio: "" }) })
    assert.equal(r.status, 413)
  })

  let messageId
  await check("stored message XSS payload is sanitized at write time", async () => {
    const payload = `<img src=x onerror="alert(1)"><script>alert(2)</script><p>hello <a href="javascript:alert(3)">x</a></p>`
    const r = await call(demoCookie, "/api/messages", { body: { title: "audit", recipient: b.username, body: payload } })
    assert.equal(r.status, 201, r.text)
    messageId = r.json.id
    const { data } = await admin.from("messages").select("body").eq("id", messageId).single()
    assert.doesNotMatch(data.body, /onerror|<script|javascript:|<img/i, data.body)
  })
  await check("sender cannot edit an already-sent message (403)", async () => {
    const r = await call(demoCookie, `/api/messages/${messageId}`, { method: "PATCH", body: { title: "changed", recipient: b.username, body: "changed", status: "sent" } })
    assert.equal(r.status, 403)
  })
  await check("sender cannot mark recipient's copy read (403)", async () => {
    const r = await call(demoCookie, `/api/messages/${messageId}`, { method: "PATCH", body: { isRead: true } })
    assert.equal(r.status, 403)
  })
  await check("third party cannot read/mark/delete someone else's message (404)", async () => {
    const mark = await call(c.cookie, `/api/messages/${messageId}`, { method: "PATCH", body: { isRead: true } })
    const del = await call(c.cookie, `/api/messages/${messageId}`, { method: "DELETE" })
    assert.equal(mark.status, 404); assert.equal(del.status, 404)
  })
  await check("recipient can mark the message read (200)", async () => {
    const r = await call(b.cookie, `/api/messages/${messageId}`, { method: "PATCH", body: { isRead: true } })
    assert.equal(r.status, 200, r.text)
  })

  await check("reader cannot add to another reader's list (404)", async () => {
    const { data: list } = await admin.from("title_lists").select("id").eq("user_profile_id", demoProfile.id).limit(1).single()
    const { data: title } = await admin.from("titles").select("id").limit(1).single()
    const r = await call(c.cookie, "/api/profile/lists", { body: { action: "add", listId: list.id, titleId: title.id } })
    assert.equal(r.status, 404)
  })
  await check("reader cannot edit another reader's diary entry (404)", async () => {
    const { data: entry } = await admin.from("reading_diary_entries").select("id").eq("user_profile_id", demoProfile.id).limit(1).maybeSingle()
    if (!entry) throw new Error("no seeded diary entry to target")
    const r = await call(c.cookie, "/api/diary", { method: "PATCH", body: { entryId: entry.id, noteText: "hijack" } })
    assert.equal(r.status, 404, r.text)
  })
  await check("non-owner cannot update a club (403)", async () => {
    const { data: club } = await admin.from("clubs").select("id").eq("owner_user_id", demoProfile.id).limit(1).maybeSingle()
    if (!club) throw new Error("no seeded club owned by the demo reader")
    const r = await call(c.cookie, `/api/clubs/${club.id}`, { body: { action: "update", name: "pwned", description: "", categories: [], joinPolicy: "open" } })
    assert.equal(r.status, 403, r.text)
  })
  await check("ordinary reader is refused every staff endpoint (403)", async () => {
    for (const [path, method, body] of [
      ["/api/staff/roles", "POST", { authUserId: c.authId, makeModerator: true }],
      ["/api/staff/suggestions", "POST", { suggestionId: crypto.randomUUID(), action: "dismiss" }],
      ["/api/staff/title-duplicate-reports", "POST", { reportId: crypto.randomUUID(), action: "dismiss" }],
      ["/api/staff/mfa", "GET", undefined],
      ["/api/staff/mfa", "POST", { action: "enroll" }],
    ]) {
      const r = await call(b.cookie, path, { method, body })
      assert.equal(r.status, 403, `${method} ${path} -> ${r.status}`)
    }
    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", c.authId).maybeSingle()
    assert.ok(!role || role.role === "user", "role was granted")
  })
  await check("staff without AAL2 is refused privileged actions (403)", async () => {
    await admin.from("user_roles").upsert({ user_id: c.authId, role: "admin" }, { onConflict: "user_id" })
    const r = await call(c.cookie, "/api/staff/roles", { body: { authUserId: b.authId, makeModerator: true } })
    await admin.from("user_roles").delete().eq("user_id", c.authId)
    assert.equal(r.status, 403, r.text)
  })
  await check("cannot follow yourself (400)", async () => {
    const r = await call(b.cookie, `/api/users/${b.profileId}/follow`, { body: { action: "follow" } })
    assert.equal(r.status, 400)
  })

  await check("review like/unlike churn produces at most one notification", async () => {
    const { data: review } = await admin.from("reviews").select("id,title_id,user_id").not("user_id", "is", null).neq("user_id", c.profileId).limit(1).maybeSingle()
    if (!review) throw new Error("no seeded review to like")
    for (let i = 0; i < 4; i += 1) {
      const r = await call(c.cookie, `/api/titles/${review.title_id}/social`, { body: { action: "toggle-review-like", reviewId: review.id } })
      assert.equal(r.status, 200, r.text)
    }
    const { count } = await admin.from("notifications").select("id", { count: "exact", head: true }).eq("actor_profile_id", c.profileId).eq("review_id", review.id).eq("event_type", "review_like")
    assert.equal(count, 1, `got ${count} notifications`)
  })

  await check("external catalog ingest is capped per account (429)", async () => {
    const { data: title } = await admin.from("titles").select("id").limit(1).single()
    const rows = Array.from({ length: 10 }, () => ({ title_id: title.id, suggested_by_profile_id: b.profileId, suggested_genres: ["FANTASY"] }))
    const { error } = await admin.from("suggestions").insert(rows)
    if (error) throw error
    const r = await call(b.cookie, "/api/titles/external", { body: { volumeId: "abc123", genres: ["FANTASY"] } })
    assert.equal(r.status, 429, r.text)
  })
} finally {
  for (const id of throwaway) {
    const { data: profile } = await admin.from("user_profiles").select("id").eq("auth_user_id", id).maybeSingle()
    if (profile) {
      await admin.from("suggestions").delete().eq("suggested_by_profile_id", profile.id)
      await admin.from("notifications").delete().eq("actor_profile_id", profile.id)
      await admin.from("review_likes").delete().eq("user_id", profile.id)
      await admin.from("messages").delete().or(`sender_profile_id.eq.${profile.id},recipient_profile_id.eq.${profile.id}`)
    }
    await admin.from("user_roles").delete().eq("user_id", id)
    await admin.auth.admin.deleteUser(id).catch(() => {})
  }
}

for (const [status, name, detail] of results) console.log(`${status}  ${name}${detail ? `\n      ${detail}` : ""}`)
const failed = results.filter(([s]) => s === "FAIL").length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
