import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Caller-scoped, never service-role: private handlers must pass this before privileged work. */
export async function requireMemberDeviceAccess(client: SupabaseClient<Database>) {
  const { data, error } = await client.rpc("member_session_active");
  if (error || data !== true) throw new Error("An active member session is required.");
}
