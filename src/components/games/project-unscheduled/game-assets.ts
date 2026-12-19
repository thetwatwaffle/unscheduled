/** Asks private storage for the signed-in member's short-lived addresses of the game's files. */
import { supabase } from "@/integrations/supabase/client";
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";

const BUCKET = "game-assets";
const FOLDER = "project-unscheduled/";
/** Long enough for a play session (music loads later); short enough that a copied address soon stops working. */
const VALID_SECONDS = 2 * 60 * 60;
const REUSE_MS = 60 * 60_000;

let cached: { at: number; userId: string; urls: Map<string, string> } | null = null;

export async function loadGameAssetUrls(): Promise<Map<string, string>> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) throw new Error("Sign in to play.");
  if (cached && cached.userId === userId && Date.now() - cached.at < REUSE_MS) return cached.urls;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(GAME_FILES.map((f) => FOLDER + f), VALID_SECONDS);
  if (error || !data) throw new Error("Game files are unavailable.");
  const urls = new Map<string, string>();
  for (const row of data) if (row.path && row.signedUrl && !row.error) urls.set(row.path.slice(FOLDER.length), row.signedUrl);
  if (urls.size === 0) throw new Error("Game files are unavailable.");
  cached = { at: Date.now(), userId, urls };
  return urls;
}

/** Forget the addresses, e.g. on sign-out. */
export function clearGameAssetUrls(): void {
  cached = null;
}
