import { useEffect, useState } from "react";
import { loadPrivateGameFiles, PRIVATE_FILES_RENEW_MS } from "./private-game-files";

/**
 * The signed-in member's addresses for a set of private game files, renewed while the page stays open.
 * `undefined` while loading, `null` when they could not be fetched.
 */
export function usePrivateGameFiles(folder: string, files: readonly string[]): ReadonlyMap<string, string> | null | undefined {
  const [urls, setUrls] = useState<ReadonlyMap<string, string> | null>();
  useEffect(() => {
    let cancelled = false;
    const load = () => {
      loadPrivateGameFiles(folder, files)
        .then((next) => { if (!cancelled) setUrls(next); })
        // A failed renewal keeps the addresses already in use; only a failed first load reports "unavailable".
        .catch(() => { if (!cancelled) setUrls((current) => current ?? null); });
    };
    load();
    const timer = window.setInterval(load, PRIVATE_FILES_RENEW_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [folder, files]);
  return urls;
}
