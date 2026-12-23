import { supabaseAdmin } from "@/integrations/supabase/client.server";

/** Pictures of a message that was just removed; the caller has already been allowed to remove it. */
export async function removeChatImages(paths: string[]) {
  if (!paths.length) return;
  const { error } = await supabaseAdmin.storage.from("chat-images").remove(paths);
  if (error) throw new Error("Chat pictures could not be removed.");
}

/** Daily sweep: pictures no live message carries (removed or deleted messages, unsent uploads) and emoji files no longer listed. */
export async function cleanupUnusedChatFiles() {
  const { data, error } = await supabaseAdmin.rpc("claim_unused_chat_files");
  if (error) throw new Error("Chat file cleanup unavailable.");
  let removed = 0;
  for (const bucket of ["chat-images", "chat-emojis"]) {
    const paths = (data ?? []).filter((row) => row.bucket === bucket).map((row) => row.path);
    if (!paths.length) continue;
    const { error: removeError } = await supabaseAdmin.storage.from(bucket).remove(paths);
    if (removeError) throw new Error("Chat file cleanup could not remove unused files.");
    removed += paths.length;
  }
  return { removed };
}
