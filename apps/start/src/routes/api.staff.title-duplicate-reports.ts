import { createFileRoute } from "@tanstack/react-router"
import { handleTitleDuplicateReportReview } from "../features/staff/staff.server"

export const Route = createFileRoute("/api/staff/title-duplicate-reports")({
  server: {
    handlers: {
      POST: ({ request }) => handleTitleDuplicateReportReview(request),
    },
  },
})
