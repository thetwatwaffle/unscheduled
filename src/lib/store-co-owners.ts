import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

// A store has its first owner (the vendor account it was made for) and at most one second owner with the same powers.
// The database decides who owns a store; this file only reads and asks.

export type StoreOwnerAccount = { userId: string; username: string; isFirstOwner: boolean };
export type SecondOwner = { vendorId: string; userId: string; username: string };

/** The accounts that run a store: shown to those owners and to admins only. */
export const storeOwnerAccountsOptions = (vendorId: string) => queryOptions({
  queryKey: ["market", "store-owner-accounts", vendorId],
  queryFn: async (): Promise<StoreOwnerAccount[]> => {
    const { data, error } = await supabase.rpc("store_co_owner", { _vendor_id: vendorId });
    if (error) throw new Error("The store's owners could not be loaded.");
    return (data ?? []).map((row) => ({ userId: row.user_id, username: row.username, isFirstOwner: row.is_first_owner }));
  },
});

/** Admin only: every store that has a second owner. */
export const secondOwnersOptions = queryOptions({
  queryKey: ["market", "second-owners"],
  queryFn: async (): Promise<SecondOwner[]> => {
    const { data, error } = await supabase.rpc("admin_store_co_owners");
    if (error) throw new Error("Second owners could not be loaded.");
    return (data ?? []).map((row) => ({ vendorId: row.vendor_id, userId: row.user_id, username: row.username }));
  },
});

/** The other owner's name for the "shared with" line, or null when the store has one owner. */
export function sharedWith(owners: readonly StoreOwnerAccount[], viewerId: string): string | null {
  if (owners.length < 2) return null;
  return owners.find((owner) => owner.userId !== viewerId)?.username ?? null;
}

/** The database's own wording for a refused action, or a plain fallback for anything else. */
const problem = (error: { code?: string; message: string }, fallback: string) => new Error(error.code === "P0001" ? error.message : fallback);

export async function addSecondOwner(vendorId: string, username: string) {
  const { error } = await supabase.rpc("set_store_co_owner", { _vendor_id: vendorId, _username: username });
  if (error) throw problem(error, "The second owner could not be added. Please try again.");
}
export async function removeSecondOwner(vendorId: string) {
  const { error } = await supabase.rpc("remove_store_co_owner", { _vendor_id: vendorId });
  if (error) throw problem(error, "The second owner could not be removed. Please try again.");
}
