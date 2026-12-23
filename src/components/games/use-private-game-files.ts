import { useEffect, useState } from "react";
import { loadPrivateGameFiles } from "./private-game-files";

const isSound = (file: string) => /\.(mp3|ogg|wav)$/.test(file);

/**
 * The signed-in member's in-memory copies of a set of private game files. Pictures come first; sound follows.
 * `undefined` while loading, `null` when they could not be fetched.
 */
export function usePrivateGameFiles(folder: string, files: readonly string[]): ReadonlyMap<string, string> | null | undefined {
  const [urls, setUrls] = useState<ReadonlyMap<string, string> | null>();
  useEffect(() => {
    let cancelled = false;
    loadPrivateGameFiles(folder, files, { later: isSound, onMore: (next) => { if (!cancelled) setUrls(next); } })
      .then((next) => { if (!cancelled) setUrls(next); })
      // A failed reload keeps the files already in use; only a failed first load reports "unavailable".
      .catch(() => { if (!cancelled) setUrls((current) => current ?? null); });
    return () => { cancelled = true; };
  }, [folder, files]);
  return urls;
}
