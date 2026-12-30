/**
 * The game's pictures are private: the page downloads them after sign-in and hands the game a
 * map of file name -> address. Game code names a file and resolves it here. Phaser-free on purpose.
 */
import { HEROES } from "./roster";
import type { FoeKind, HeroId } from "./types";

export const heroFile = (id: HeroId): string => `hero_${id}.webp`;
export const foeFile = (kind: FoeKind): string => `foe_${kind}.webp`;
export const ITEMS_FILE = "items.webp";
export const PORTRAITS_FILE = "portraits.webp";
export const BOX_FILE = "cereal_box.webp";
export const TOYS_FILE = "toys.webp";

/** Every file the game needs, relative to the private folder "breakfast-club/". There are no sound files. */
export const BREAKFAST_CLUB_FILES: readonly string[] = [
  PORTRAITS_FILE,
  ITEMS_FILE,
  BOX_FILE,
  TOYS_FILE,
  foeFile("grunt"),
  foeFile("shotgun"),
  foeFile("drone"),
  ...HEROES.map((h) => heroFile(h.id)),
];

let addresses: ReadonlyMap<string, string> = new Map();

export function setAssetUrls(next: ReadonlyMap<string, string>): void {
  addresses = next;
}
/** The address of a game file, or "" when there is none (a simple placeholder is drawn instead). */
export function assetUrl(file: string): string {
  return addresses.get(file) ?? "";
}
