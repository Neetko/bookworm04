import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleInviteCandidates } from "../features/social/invite-candidates.server"

export const Route = createFileRoute("/api/community/clubs/$id/invite-candidates")({ server: { handlers: { ANY: methodNotAllowed, GET: ({ request, params }) => handleInviteCandidates(request, params.id) } } })
