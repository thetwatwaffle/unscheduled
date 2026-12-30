import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Accounts an owner has individually allowed to generate invite links (both kinds). Owners only; the database refuses everyone else. */
export const invitePermissionsOptions = queryOptions({
  queryKey: ["invite-permissions"],
  queryFn: async (): Promise<string[]> => {
    const { data, error } = await supabase.rpc("admin_account_invite_permissions");
    if (error) throw new Error("Invite access could not be loaded.");
    return data ?? [];
  },
});

export async function setInvitePermission(userId: string, on: boolean) {
  const { error } = await supabase.rpc("set_account_invite_permission", { _user_id: userId, _on: on });
  if (error) throw new Error("Could not change invite access.");
}
