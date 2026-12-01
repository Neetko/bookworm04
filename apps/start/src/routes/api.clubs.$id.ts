import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleClubMutation } from "../features/clubs/write.server"

export const Route = createFileRoute("/api/clubs/$id")({
  server: { handlers: { ANY: methodNotAllowed, POST: ({ request, params }) => handleClubMutation(request, params.id) } },
})
