/** Asks private storage for the signed-in member's short-lived addresses of game files. */
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "game-assets";
/**
 * Addresses last ten minutes, so a suspended or signed-out member's copies stop working quickly; an open game
 * asks for fresh ones every five minutes (each request re-checks the member's access).
 */
const VALID_SECONDS = 10 * 60;
const REUSE_MS = 4 * 60_000;

const cached = new Map<string, { at: number; userId: string; urls: Map<string, string> }>();

/** Addresses keyed by file name inside `folder` (which ends with "/"). Throws when signed out or when storage refuses. */
export async function loadPrivateGameFiles(folder: string, files: readonly string[]): Promise<Map<string, string>> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) throw new Error("Sign in to play.");
  // One entry per folder and file list, so a member who has just bought a pack is not handed the old list's answer.
  const key = `${folder}\n${files.join("\n")}`;
  const hit = cached.get(key);
  if (hit && hit.userId === userId && Date.now() - hit.at < REUSE_MS) return hit.urls;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(files.map((f) => folder + f), VALID_SECONDS);
  if (error || !data) throw new Error("Game files are unavailable.");
  const urls = new Map<string, string>();
  for (const row of data) if (row.path && row.signedUrl && !row.error) urls.set(row.path.slice(folder.length), row.signedUrl);
  if (urls.size === 0) throw new Error("Game files are unavailable.");
  cached.set(key, { at: Date.now(), userId, urls });
  return urls;
}

/** How often a page that stays open should ask again, so its addresses never run out mid-session. */
export const PRIVATE_FILES_RENEW_MS = REUSE_MS + 60_000;

/** Forget the addresses, e.g. on sign-out. */
export function clearPrivateGameFiles(): void {
  cached.clear();
}
