import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleTitleDuplicateReport } from "../features/titles/duplicate-report.server"

export const Route = createFileRoute("/api/titles/$id/duplicate-report")({
  server: {
    handlers: { ANY: methodNotAllowed,
      POST: ({ request, params }) => handleTitleDuplicateReport(request, params.id),
    },
  },
})
