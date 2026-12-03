import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleExternalCatalogIngest, handleExternalGenreSuggestion } from "../features/titles/external.server"

export const Route = createFileRoute("/api/titles/external")({
  server: { handlers: { ANY: methodNotAllowed, GET: ({ request }) => handleExternalGenreSuggestion(request), POST: ({ request }) => handleExternalCatalogIngest(request) } },
})
