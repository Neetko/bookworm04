// Runs the TanStack Start app locally against local Supabase with the root .env.local.
//   node scripts/local-app.mjs dev    -> Vite dev server (hot reload)
//   node scripts/local-app.mjs demo   -> production build, served like the hosted app
// Both enable the local-only email/password sign-in; the app refuses it unless the app
// origin and Supabase are both loopback addresses (see apps/start/src/server/local-auth.server.ts).
import { spawnSync, spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { config } from "dotenv"

const mode = process.argv[2] === "demo" ? "demo" : "dev"
if (!existsSync(".env.local")) {
  console.error("Missing .env.local. Run `supabase start`, then copy .env.example to .env.local and fill in the local values.")
  process.exit(1)
}
config({ path: ".env.local", quiet: true })

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? ""
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(supabaseUrl.trim())) {
  console.error(`The local demo only runs against local Supabase; .env.local points at ${supabaseUrl || "nothing"}.`)
  process.exit(1)
}

const env = {
  ...process.env,
  HOST: "localhost",
  PORT: "3101",
  PUBLIC_APP_ORIGIN: "http://localhost:3101",
  BOOKWORM_LOCAL_PASSWORD_AUTH: "1",
}

if (mode === "demo") {
  const build = spawnSync("pnpm", ["--dir", "apps/start", "build"], { stdio: "inherit", env })
  if (build.status !== 0) process.exit(build.status ?? 1)
}
const child = mode === "demo"
  ? spawn("node", ["apps/start/.output/server/index.mjs"], { stdio: "inherit", env })
  : spawn("pnpm", ["--dir", "apps/start", "dev"], { stdio: "inherit", env })
console.log(`\nBookworm (${mode}) → http://localhost:3101  ·  demo login: demo@bookworm.test / BookwormDemo!2026\n`)
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal))
child.on("exit", (code) => process.exit(code ?? 0))
