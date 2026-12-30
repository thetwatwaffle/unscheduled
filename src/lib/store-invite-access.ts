import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type InviteCustomer = { userId: string; name: string; grantedAt: string; joined: number };

/** Vendor only: the customers this store has given invite access to. */
export const inviteCustomersOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "invite-access", vendorId],
  queryFn: async (): Promise<InviteCustomer[]> => {
    const { data, error } = await supabase.rpc("vendor_invite_grants_list", { _vendor_id: vendorId });
    if (error) throw new Error("Your invite list could not be loaded.");
    return (data ?? []).map((row) => ({ userId: row.user_id, name: row.display_name, grantedAt: row.granted_at, joined: Number(row.joined) }));
  },
});

/** The database's own wording for a refused action, or a plain fallback for anything else. */
const problem = (error: { code?: string; message: string }, fallback: string) => new Error(error.code === "P0001" ? error.message : fallback);

export async function giveInviteAccess(vendorId: string, username: string) {
  const { error } = await supabase.rpc("grant_vendor_invite_access", { _vendor_id: vendorId, _username: username });
  if (error) throw problem(error, "Invite access could not be given. Please try again.");
}
export async function removeInviteAccess(vendorId: string, userId: string) {
  const { error } = await supabase.rpc("revoke_vendor_invite_access", { _vendor_id: vendorId, _user_id: userId });
  if (error) throw problem(error, "Invite access could not be removed. Please try again.");
}
