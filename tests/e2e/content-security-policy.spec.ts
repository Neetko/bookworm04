import { expect, test } from "@playwright/test"

test("public pages hydrate while inline event payloads are blocked", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const response = await page.goto("/about")
  expect(response?.status()).toBe(200)

  const policy = response?.headers()["content-security-policy"] ?? ""
  expect(policy).toContain("script-src 'self' 'nonce-")
  expect(policy).toContain("script-src-attr 'none'")

  await expect(page.getByRole("heading", { name: /about/i })).toBeVisible()
  await page.getByLabel("Open navigation menu").click()
  await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("group").getByRole("link", { name: "Search Titles" })).toBeVisible()

  await page.evaluate(() => {
    ;(window as Window & { cspPayloadRan?: boolean }).cspPayloadRan = false
    document.body.insertAdjacentHTML(
      "beforeend",
      '<img src="/missing-csp-test.png" onerror="window.cspPayloadRan=true">'
    )
  })

  await page.waitForFunction(() => {
    const image = document.querySelector('img[src="/missing-csp-test.png"]')
    return image instanceof HTMLImageElement && image.complete
  })
  expect(await page.evaluate(() => (window as Window & { cspPayloadRan?: boolean }).cspPayloadRan)).toBe(false)
})

test("API responses and protected redirects keep security headers", async ({ request }) => {
  // JSON API responses are not documents, so they carry nosniff + a JSON type rather than a page CSP.
  for (const [path, status] of [["/api/notifications", 401], ["/api/messages", 405]] as const) {
    const api = await request.get(path)
    expect(api.status(), path).toBe(status)
    expect(api.headers()["content-type"], path).toContain("application/json")
    expect(api.headers()["x-content-type-options"], path).toBe("nosniff")
    expect(api.headers()["cache-control"], path).toContain("no-store")
  }

  const redirect = await request.get("/messages?folder=inbox&page=1", { maxRedirects: 0 })
  expect(redirect.status()).toBeGreaterThanOrEqual(300)
  expect(redirect.status()).toBeLessThan(400)
  // A bodiless redirect needs no page CSP, but must stay private and point at sign-in.
  expect(redirect.headers()["location"]).toBe("/auth")
  expect(redirect.headers()["cache-control"]).toContain("no-store")
})
