import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleTitleEngagement } from "../features/titles/engagement.server"

export const Route = createFileRoute("/api/titles/$id/reading")({
  server: {
    handlers: { ANY: methodNotAllowed,
      POST: async ({ request, params }) => handleTitleEngagement(request, params.id),
    },
  },
})
