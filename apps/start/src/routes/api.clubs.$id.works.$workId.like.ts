import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { toggleWriterLike } from "../features/writer/write.server"
export const Route = createFileRoute("/api/clubs/$id/works/$workId/like")({ server: { handlers: { ANY: methodNotAllowed, POST: ({ params }) => toggleWriterLike(params.id, params.workId) } } })
