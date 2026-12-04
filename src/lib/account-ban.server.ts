/** Retry-safe permanent ban: deny stale sessions first, then revoke chat and delete the account. */
export async function permanentlyBanMember(userId: string, actorId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date().toISOString();
  const { error } = await supabaseAdmin.from("account_restrictions").upsert({ user_id: userId, banned_at: now, invalid_before: now, acted_by: actorId });
  if (error) return { success: false, message: "Ban could not be saved." };
  const { error: authBanError } = await supabaseAdmin.auth.admin.updateUserById(userId, { ban_duration: "876000h" });
  if (authBanError) return { success: false, message: "Member access is blocked. Retry to finish deleting the account." };
  try {
    const { revokeMemberPrivateChat } = await import("./chat-ban.server");
    const { removeAccountImages } = await import("./moderation.server");
    await revokeMemberPrivateChat(userId);
    const { data: vendor, error: vendorError } = await supabaseAdmin.from("vendors").select("id").eq("user_id", userId).maybeSingle();
    if (vendorError) throw vendorError;
    if (vendor) {
      const { data: unsettled, error: ordersError } = await supabaseAdmin.from("market_orders").select("id").eq("vendor_id", vendor.id).in("status", ["funding", "pending", "accepted", "escrow", "disputed", "refunding", "finalizing"]).limit(1);
      if (ordersError) throw ordersError;
      if (unsettled.length) return { success: false, message: "Website and private chat access are blocked. Account deletion is paused until the vendor's unsettled orders finish; retry Ban afterward." };
    }
    await removeAccountImages(userId);
    for (const table of ["cart_items", "product_reviews", "vendors"] as const) {
      const { error: cleanupError } = await supabaseAdmin.from(table).delete().eq("user_id", userId);
      if (cleanupError) throw cleanupError;
    }
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId, false);
    if (deleteError) throw deleteError;
    await supabaseAdmin.from("account_observed_ips").delete().eq("user_id", userId);
    await supabaseAdmin.from("account_login_history").delete().eq("user_id", userId);
    return { success: true, message: "Account permanently deleted and private chat access revoked. The old username and password no longer work." };
  } catch {
    return { success: false, message: "Website access is blocked. Retry Ban to complete private chat restriction and account deletion." };
  }
}
