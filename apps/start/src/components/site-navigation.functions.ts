import { createServerFn } from "@tanstack/react-start"
import { safePublicImageUrl } from "../server/images.server"
import { createRequestSupabaseClient } from "../server/supabase.server"

export type NavigationViewer = {
  profileId: string | null
  name: string
  avatarUrl: string | null
  role: "admin" | "moderator" | "user"
  onboarded: boolean
}

export const getNavigationViewer = createServerFn({ method: "GET" })
  .handler(async (): Promise<NavigationViewer | null> => {
    const supabase = createRequestSupabaseClient()
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error || !user) return null
    const [{ data: profile }, { data: role }] = await Promise.all([
      supabase.from("user_profiles").select("id,username,avatar_url,onboarding_completed_at").eq("auth_user_id", user.id).maybeSingle(),
      supabase.from("user_roles").select("role").eq("user_id", user.id).maybeSingle(),
    ])
    return {
      profileId: profile?.id ?? null,
      name: profile?.username?.trim() || "Account",
      avatarUrl: safePublicImageUrl(profile?.avatar_url),
      role: role?.role === "admin" || role?.role === "moderator" ? role.role : "user",
      onboarded: Boolean(profile?.onboarding_completed_at),
    }
  })
