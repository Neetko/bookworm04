import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleClubCreate } from "../features/clubs/write.server"

export const Route = createFileRoute("/api/clubs")({
  server: { handlers: { ANY: methodNotAllowed, POST: ({ request }) => handleClubCreate(request) } },
})
