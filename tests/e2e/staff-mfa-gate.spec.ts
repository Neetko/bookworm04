import { createHmac } from "node:crypto"
import { expect, test } from "@playwright/test"
import { signInWithPassword } from "./helpers/auth"
import { createAdminTestClient } from "./helpers/supabase"

function currentTotp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits = 0
  let value = 0
  const bytes: number[] = []

  for (const letter of secret.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | alphabet.indexOf(letter)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >>> bits) & 0xff)
    }
  }

  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest()
  const offset = digest[digest.length - 1] & 0x0f
  const number = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000
  return number.toString().padStart(6, "0")
}

test("staff pages require authenticator verification before loading privileged data", async ({ page }) => {
  test.setTimeout(90_000)
  const admin = createAdminTestClient()
  const email = `staff-mfa-${Date.now()}@bookworm.test`
  const password = "StaffMfaTest!2026"
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  })

  if (createError || !created.user) throw createError ?? new Error("Could not create staff test user")

  try {
    const { error: roleError } = await admin.from("user_roles").upsert({
      user_id: created.user.id,
      role: "admin",
    }, { onConflict: "user_id" })
    expect(roleError).toBeNull()

    const { error: onboardingError } = await admin.from("user_profiles")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("auth_user_id", created.user.id)
    expect(onboardingError).toBeNull()

    await signInWithPassword(page, email, password)

    // Before AAL2: staff pages show only the verification gate, never privileged data.
    await page.goto("/admin/moderators?q=")
    await expect(page.getByRole("heading", { name: "Staff verification" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Set up authenticator" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Moderator access" })).toHaveCount(0)

    await page.goto("/admin/suggestions")
    await expect(page.getByRole("heading", { name: "Staff verification" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "Suggestions", exact: true })).toHaveCount(0)

    await page.goto("/admin/moderators?q=")
    await page.getByRole("button", { name: "Set up authenticator" }).click()
    await expect(page.getByAltText("Authenticator QR code")).toBeVisible()
    const secret = (await page.locator("code").textContent())?.trim()
    expect(secret).toBeTruthy()
    await page.getByRole("textbox", { name: "Authenticator code" }).fill(currentTotp(secret!))
    await page.getByRole("button", { name: "Verify", exact: true }).click()
    await expect(page.getByRole("heading", { name: "Moderator access" })).toBeVisible()
    await expect(page.getByRole("textbox", { name: "Search users by username" })).toBeVisible()

    await page.goto("/admin/suggestions")
    await expect(page.getByRole("heading", { name: "Suggestions", exact: true })).toBeVisible()
  } finally {
    await admin.auth.admin.deleteUser(created.user.id)
  }
})
