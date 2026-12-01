// Fallback for API routes: an undefined method must not fall through to the HTML page renderer.
export function methodNotAllowed() {
  return Response.json({ error: "Method not allowed" }, { status: 405, headers: { "Cache-Control": "private, no-store, max-age=0" } })
}
