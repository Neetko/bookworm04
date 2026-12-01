import { expect, test } from "@playwright/test"
import { signInAsDemoReader, signOut, signUpLocalReader } from "./helpers/auth"
import { createAdminTestClient } from "./helpers/supabase"

test("the seeded local reviewer can sign in to a populated feed", async ({ page }) => {
  await signInAsDemoReader(page)

  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible()
  await expect(page.getByText("Ava Quill")).toBeVisible()
  await expect(page.getByText("started reading")).toBeVisible()
})

test("a fresh local sign-up goes directly to onboarding", async ({ page }) => {
  const email = await signUpLocalReader(page)

  await expect(page).toHaveURL(/\/onboarding$/)
  await expect(page.getByRole("heading", { name: "Make Bookworm yours." })).toBeVisible()

  for (const path of ["/", "/diary", "/messages", "/profile"]) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/onboarding$/)
  }

  const finish = page.getByRole("button", { name: "Finish setup", exact: true })
  await page.getByLabel("Username").fill(`Reader${email.match(/\d+/)?.[0] ?? Date.now()}`)
  await expect(finish).toBeDisabled()
  await page.getByRole("button", { name: "HORROR", exact: true }).click()
  await page.getByRole("button", { name: "SCI-FI", exact: true }).click()
  await expect(page.getByRole("button", { name: "HORROR", exact: true })).toHaveAttribute("aria-pressed", "true")
  await finish.click()
  await expect(page).toHaveURL(/\/$/)

  const admin = createAdminTestClient()
  const { data: profile, error } = await admin
    .from("user_profiles")
    .select("favorite_genres,onboarding_completed_at")
    .eq("email", email)
    .single()

  expect(error).toBeNull()
  expect(profile?.favorite_genres).toEqual(["HORROR", "SCI-FI"])
  expect(profile?.onboarding_completed_at).toBeTruthy()
})

test("a reader who completed onboarding cannot return to onboarding", async ({ page }) => {
  await signInAsDemoReader(page)
  await page.goto("/onboarding")

  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible()
})

test("guests are redirected away from protected reading routes", async ({ page }) => {
  for (const path of ["/diary", "/messages", "/notifications", "/profile", "/onboarding"]) {
    await page.goto(path)
    await expect(page).toHaveURL(/\/auth$/)
  }
})

test("logging out removes access to protected reading routes", async ({ page }) => {
  await signInAsDemoReader(page)
  await signOut(page)

  await page.goto("/diary")
  await expect(page).toHaveURL(/\/auth$/)
})
