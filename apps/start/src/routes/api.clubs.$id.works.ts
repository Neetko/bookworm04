import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { saveWriterWork } from "../features/writer/write.server"
export const Route = createFileRoute("/api/clubs/$id/works")({ server: { handlers: { ANY: methodNotAllowed, POST: ({ request, params }) => saveWriterWork(request, params.id) } } })
