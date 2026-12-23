/**
 * Fetches private game files with the signed-in member's own session and keeps them in this tab's memory.
 * No shareable link is ever issued: storage re-checks the member's access on every file, so nothing outlives
 * a suspension or sign-out except what this tab had already downloaded.
 */
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "game-assets";
const AT_ONCE = 6;

let owner: string | undefined;
/** Storage path -> in-memory address, for the current member only. */
const held = new Map<string, string>();
const fetching = new Map<string, Promise<string | null>>();

function fetchFile(path: string, userId: string): Promise<string | null> {
  const ready = held.get(path);
  if (ready) return Promise.resolve(ready);
  const running = fetching.get(path);
  if (running) return running;
  const started = supabase.storage.from(BUCKET).download(path)
    .then(({ data, error }) => {
      // A member who signed out or changed while the file was on its way gets nothing.
      if (error || !data || owner !== userId) return null;
      const address = URL.createObjectURL(data);
      held.set(path, address);
      return address;
    })
    .catch(() => null)
    .finally(() => { fetching.delete(path); });
  fetching.set(path, started);
  return started;
}

async function fetchAll(paths: readonly string[], userId: string): Promise<void> {
  let next = 0;
  const worker = async () => { while (next < paths.length) await fetchFile(paths[next++] as string, userId); };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, paths.length) }, worker));
}

function addressesFor(folder: string, files: readonly string[]): Map<string, string> {
  const urls = new Map<string, string>();
  for (const file of files) { const address = held.get(folder + file); if (address) urls.set(file, address); }
  return urls;
}

export type PrivateGameFileOptions = {
  /** Files the caller can start without (e.g. music); they arrive afterwards through `onMore`. */
  later?: (file: string) => boolean;
  onMore?: ((urls: Map<string, string>) => void) | undefined;
};

/**
 * In-memory addresses keyed by file name inside `folder` (which ends with "/"). A file storage refuses is
 * simply absent. Throws when signed out or when nothing could be fetched.
 */
export async function loadPrivateGameFiles(folder: string, files: readonly string[], options: PrivateGameFileOptions = {}): Promise<Map<string, string>> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) { clearPrivateGameFiles(); throw new Error("Sign in to play."); }
  if (owner !== userId) { clearPrivateGameFiles(); owner = userId; }
  const later = options.later;
  const first = later ? files.filter((f) => !later(f)) : files;
  await fetchAll(first.map((f) => folder + f), userId);
  const urls = addressesFor(folder, first);
  if (urls.size === 0) throw new Error("Game files are unavailable.");
  if (later && first.length < files.length) {
    void fetchAll(files.filter(later).map((f) => folder + f), userId)
      .then(() => { if (owner === userId) options.onMore?.(addressesFor(folder, files)); });
  }
  return urls;
}

/** Drop every file held in memory, e.g. on sign-out or when another member signs in. */
export function clearPrivateGameFiles(): void {
  for (const address of held.values()) URL.revokeObjectURL(address);
  held.clear();
  owner = undefined;
}
