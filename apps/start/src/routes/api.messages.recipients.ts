import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleRecipientSearch } from "../features/messages/write.server"

export const Route = createFileRoute("/api/messages/recipients")({
  server: { handlers: { ANY: methodNotAllowed, GET: ({ request }) => handleRecipientSearch(request) } },
})
