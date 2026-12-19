/** Asks private storage for the signed-in member's short-lived addresses of game files. */
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "game-assets";
/** Long enough for a play session (sound loads later); short enough that a copied address soon stops working. */
const VALID_SECONDS = 2 * 60 * 60;
const REUSE_MS = 60 * 60_000;

const cached = new Map<string, { at: number; userId: string; urls: Map<string, string> }>();

/** Addresses keyed by file name inside `folder` (which ends with "/"). Throws when signed out or when storage refuses. */
export async function loadPrivateGameFiles(folder: string, files: readonly string[]): Promise<Map<string, string>> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) throw new Error("Sign in to play.");
  const hit = cached.get(folder);
  if (hit && hit.userId === userId && Date.now() - hit.at < REUSE_MS) return hit.urls;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(files.map((f) => folder + f), VALID_SECONDS);
  if (error || !data) throw new Error("Game files are unavailable.");
  const urls = new Map<string, string>();
  for (const row of data) if (row.path && row.signedUrl && !row.error) urls.set(row.path.slice(folder.length), row.signedUrl);
  if (urls.size === 0) throw new Error("Game files are unavailable.");
  cached.set(folder, { at: Date.now(), userId, urls });
  return urls;
}

/** How often a page that stays open should ask again, so its addresses never run out mid-session. */
export const PRIVATE_FILES_RENEW_MS = REUSE_MS + 60_000;

/** Forget the addresses, e.g. on sign-out. */
export function clearPrivateGameFiles(): void {
  cached.clear();
}
