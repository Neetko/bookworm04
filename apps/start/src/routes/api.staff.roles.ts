import { methodNotAllowed } from "../server/method-not-allowed.server"
import { createFileRoute } from "@tanstack/react-router"
import { handleRoleChange } from "../features/staff/staff.server"

export const Route = createFileRoute("/api/staff/roles")({ server: { handlers: { ANY: methodNotAllowed, POST: ({ request }) => handleRoleChange(request) } } })
