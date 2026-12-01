import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleFollow } from "../features/social/follow.server"

export const Route = createFileRoute("/api/users/$id/follow")({ server: { handlers: { ANY: methodNotAllowed, POST: ({ request, params }) => handleFollow(request, params.id) } } })
