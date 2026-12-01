import { expect, type Page } from "@playwright/test"
import { DEMO_READER, uniqueLocalReaderEmail } from "../fixtures/demo"

const primaryNav = (page: Page) => page.getByRole("navigation", { name: "Primary navigation" })

export function accountMenu(page: Page, username: string = DEMO_READER.username) {
  return page.locator("summary").filter({ hasText: username })
}

async function openAuthDialog(page: Page, path: string, mode: "Sign in" | "Sign up") {
  await page.goto(path)
  await primaryNav(page).getByRole("link", { name: mode, exact: true }).click()
  const dialog = page.getByRole("dialog")
  await expect(dialog).toBeVisible()
  return dialog
}

export async function signInWithPassword(page: Page, email: string, password: string, path = "/") {
  const dialog = await openAuthDialog(page, path, "Sign in")
  await dialog.getByLabel("Email address").fill(email)
  await dialog.getByLabel("Your Password").fill(password)
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click()
  await expect(page.getByRole("dialog")).toHaveCount(0)
}

export async function signInAsDemoReader(page: Page, path = "/") {
  await signInWithPassword(page, DEMO_READER.email, DEMO_READER.password, path)
  // Local sign-in returns the reader to the page they started from.
  await expect(page).toHaveURL((url) => url.pathname === new URL(path, url).pathname)
  await expect(accountMenu(page)).toBeVisible()
}

export async function signUpLocalReader(page: Page, path = "/search-titles") {
  const email = uniqueLocalReaderEmail()
  const dialog = await openAuthDialog(page, path, "Sign up")
  await dialog.getByLabel("Email address").fill(email)
  await dialog.getByLabel("Your Password").fill("LocalReader!2026")
  await dialog.getByRole("button", { name: "Sign up", exact: true }).click()

  return email
}

export async function signOut(page: Page, username: string = DEMO_READER.username) {
  await accountMenu(page, username).click()
  await page.getByRole("button", { name: "Log out" }).click()

  await expect(primaryNav(page).getByRole("link", { name: "Sign in", exact: true })).toBeVisible()
  await expect(primaryNav(page).getByRole("link", { name: "Sign up", exact: true })).toBeVisible()
}
