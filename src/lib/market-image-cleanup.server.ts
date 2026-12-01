import { supabaseAdmin } from "@/integrations/supabase/client.server";

export async function cleanupUnusedMarketImages() {
  const { data, error } = await supabaseAdmin.rpc("claim_unused_market_images");
  if (error) throw new Error("Photo cleanup unavailable.");
  const paths = (data ?? []).map((row) => row.path);
  if (!paths.length) return { removed: 0 };
  // Database claims prevent a vendor from reattaching any file while it is removed.
  const { error: removeError } = await supabaseAdmin.storage.from("market").remove(paths);
  if (removeError) {
    await supabaseAdmin.from("market_images").update({ deleting_at: null }).in("path", paths);
    throw new Error("Photo cleanup could not remove unused files.");
  }
  const { error: registryError } = await supabaseAdmin.from("market_images").delete().in("path", paths).not("deleting_at", "is", null);
  if (registryError) throw new Error("Photo cleanup records could not be finalized.");
  return { removed: paths.length };
}