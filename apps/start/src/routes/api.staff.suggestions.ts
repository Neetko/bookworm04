import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleSuggestionReview } from "../features/staff/staff.server"

export const Route = createFileRoute("/api/staff/suggestions")({ server: { handlers: { ANY: methodNotAllowed, POST: ({ request }) => handleSuggestionReview(request) } } })
