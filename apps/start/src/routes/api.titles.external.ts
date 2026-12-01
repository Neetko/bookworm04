import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleExternalCatalogIngest } from "../features/titles/external.server"

export const Route = createFileRoute("/api/titles/external")({
  server: { handlers: { ANY: methodNotAllowed, POST: ({ request }) => handleExternalCatalogIngest(request) } },
})
