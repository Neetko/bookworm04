import { z } from "zod"
import { readBoundedJson } from "../../server/bounded-json.server"
import { createAdminSupabaseClient } from "../../server/supabase-admin.server"
import { createRequestSupabaseClient } from "../../server/supabase.server"

const uuid = z.string().uuid().toLowerCase()
const reportSchema = z.object({ duplicateTitleId: uuid }).strict()

export async function handleTitleDuplicateReport(request: Request, id: string) {
  const supabase = createRequestSupabaseClient()
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) return Response.json({ error: "Sign in to report a duplicate" }, { status: 401 })

  const body = await readBoundedJson(request, 512)
  if (!body.ok) return Response.json({ error: body.error }, { status: body.status })
  const titleId = uuid.safeParse(id)
  const report = reportSchema.safeParse(body.value)
  if (!titleId.success || !report.success || titleId.data === report.data.duplicateTitleId) {
    return Response.json({ error: "Choose a different Bookworm title" }, { status: 400 })
  }

  const { data: profile, error: profileError } = await supabase.from("user_profiles")
    .select("id").eq("auth_user_id", user.id).maybeSingle()
  if (profileError) return Response.json({ error: "Could not load your profile" }, { status: 500 })
  if (!profile) return Response.json({ error: "Create a profile to report a duplicate" }, { status: 403 })

  const admin = createAdminSupabaseClient()
  if (!admin) return Response.json({ error: "Duplicate reporting is unavailable" }, { status: 503 })
  const { data, error } = await admin.rpc("submit_title_duplicate_report", {
    p_title_id: titleId.data,
    p_duplicate_title_id: report.data.duplicateTitleId,
    p_reporter_profile_id: profile.id,
  })
  if (error) return Response.json({ error: "Could not submit the duplicate report" }, { status: 500 })
  switch (data) {
    case "submitted": return Response.json({ submitted: true }, { status: 201 })
    case "already_reported": return Response.json({ submitted: false })
    case "missing": return Response.json({ error: "One of these titles is no longer available" }, { status: 404 })
    case "rate_limited": return Response.json({ error: "Duplicate report limit reached. Try again later." }, { status: 429 })
    default: return Response.json({ error: "Could not submit the duplicate report" }, { status: 500 })
  }
}
