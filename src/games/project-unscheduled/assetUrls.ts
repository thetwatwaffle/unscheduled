/**
 * The game's artwork and sound are private: they sit in members-only storage, and the page fetches them
 * with the member's session after sign-in and keeps them in the tab's memory. Game code keeps using its logical paths and resolves them here.
 * Phaser-free on purpose.
 */
import { ASSET_ROOT } from "./config";

let addresses: ReadonlyMap<string, string> = new Map();

/** Called by the page once the signed-in member's addresses have arrived. Keys are paths relative to ASSET_ROOT. */
export function setAssetUrls(next: ReadonlyMap<string, string>): void {
  addresses = next;
  for (const tell of [...listeners]) tell();
}

const listeners = new Set<() => void>();
/** Runs `tell` each time more addresses arrive (music follows the artwork). Returns the function that stops it. */
export function onAssetUrls(tell: () => void): () => void {
  listeners.add(tell);
  return () => { listeners.delete(tell); };
}

/** The private address of a game file, or "" when the member has none for it (placeholder art or silence takes over). */
export function assetUrl(path: string): string {
  const key = path.startsWith(`${ASSET_ROOT}/`) ? path.slice(ASSET_ROOT.length + 1) : path;
  return addresses.get(key) ?? "";
}
