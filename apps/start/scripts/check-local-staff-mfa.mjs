// LOCAL ONLY: a password-level (AAL1) session must not enroll a second authenticator on a staff account.
import { createRequire } from "node:module"
import { createHmac } from "node:crypto"
const require = createRequire(import.meta.url)
const { createClient } = require("@supabase/supabase-js")
const { createServerClient } = require("@supabase/ssr")
const APP = process.env.START_URL ?? "http://localhost:3101"
const SUPA = process.env.NEXT_PUBLIC_SUPABASE_URL, ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
if (!/127\.0\.0\.1|localhost/.test(SUPA)) throw new Error("local only")
const admin = createClient(SUPA, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const totp = (secret) => { const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = ""; for (const c of secret.replace(/=+$/, "")) bits += a.indexOf(c).toString(2).padStart(5, "0"); const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2))); const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000))); const h = createHmac("sha1", key).update(ctr).digest(); const o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0") }
const email = `audit-mfa-${Date.now()}@bookworm.test`, password = `Audit!${Date.now()}x`
const { data: created } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
const id = created.user.id
let exit = 1
try {
  await admin.from("user_profiles").insert({ auth_user_id: id, username: `audit_mfa_${Date.now()}` })
  await admin.from("user_roles").upsert({ user_id: id, role: "moderator" }, { onConflict: "user_id" })
  const plain = createClient(SUPA, ANON, { auth: { persistSession: false } })
  await plain.auth.signInWithPassword({ email, password })
  const { data: f } = await plain.auth.mfa.enroll({ factorType: "totp", friendlyName: "audit" })
  const { data: ch } = await plain.auth.mfa.challenge({ factorId: f.id })
  const v = await plain.auth.mfa.verify({ factorId: f.id, challengeId: ch.id, code: totp(f.totp.secret) })
  if (v.error) throw v.error
  // Fresh password-only (AAL1) session, as a stolen session would be.
  const jar = new Map()
  const ssr = createServerClient(SUPA, ANON, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } })
  await ssr.auth.signInWithPassword({ email, password })
  const cookie = [...jar].map(([n, v]) => `${n}=${v}`).join("; ")
  const r = await fetch(`${APP}/api/staff/mfa`, { method: "POST", headers: { cookie, Origin: APP, "Content-Type": "application/json" }, body: JSON.stringify({ action: "enroll" }) })
  const { data: factors } = await admin.auth.admin.mfa.listFactors({ userId: id })
  console.log(`AAL1 enroll attempt -> HTTP ${r.status} ${await r.text()}; factors now: ${factors.factors.length}`)
  exit = r.status === 409 && factors.factors.length === 1 ? 0 : 1
} finally {
  await admin.from("user_roles").delete().eq("user_id", id)
  await admin.from("user_profiles").delete().eq("auth_user_id", id)
  await admin.auth.admin.deleteUser(id)
}
process.exit(exit)
