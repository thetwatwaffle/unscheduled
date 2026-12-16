/**
 * THE one list of every asset the game uses: key -> optional file path.
 *
 * At boot the game tries to load each path. If an image is missing, or its
 * path is null, a clean placeholder is drawn at runtime under the same key
 * (see placeholders/). So real art is swapped in by dropping a file at the
 * listed path under public/ — no code change needed.
 *
 * Everything lives under public/game/project-unscheduled/: characters/,
 * tiles/<theme>/, ui/, items/, and (planned) enemies/, boss/, vendor/, sfx/.
 *
 * Tile, UI and item atlases are the exception: they are real art with a JSON that
 * the map builder depends on, so they are required and have no placeholder.
 */
import { BOSSES } from "./bosses";
import { CHARACTERS } from "./characters";
import { ASSET_ROOT, FRAME } from "./config";
import { ENEMIES } from "./enemies";
import { THEMES } from "./themes";
import { VENDOR_SPRITE } from "./vendor/stock";

export type PlaceholderShape =
  | "humanoid" | "turret" | "blob" | "bullet" | "portal" | "panel";

export interface PlaceholderSpec {
  shape: PlaceholderShape;
  /** Texture size in pixels. */
  w: number;
  h: number;
  color: number;
  accent: number;
}

export interface AssetEntry {
  /** Path under public/, or null for "placeholder only". */
  path: string | null;
  /** Defaults to "image". */
  kind?: "image" | "spritesheet" | "atlas" | "audio";
  /** Frame size, for spritesheets. */
  frame?: { frameWidth: number; frameHeight: number };
  /** The atlas's JSON file (TexturePacker hash), for atlases. */
  json?: string;
  /** "nearest" keeps pixel art crisp (tiles, UI). Default is smooth (characters). */
  filter?: "nearest" | "linear";
  /** The game cannot run without it: boot stops with a message if it fails to load. */
  required?: boolean;
  /** What to draw when there is no file. Audio has none: missing sound is silence. */
  placeholder?: PlaceholderSpec;
}

const ph = (shape: PlaceholderShape, w: number, h: number, color: number, accent: number): PlaceholderSpec => ({ shape, w, h, color, accent });
const at = (path: string) => `${ASSET_ROOT}/${path}`;

/** Texture key of the items atlas. */
export const ITEMS_ATLAS = "items";

/**
 * Frame names inside the items atlas. Weapons use icon/<id>, inhand/<id> and
 * proj/<type> straight from weapons.ts; everything else is named here.
 */
export const ITEM_FRAMES = {
  /** Animations declared in the atlas JSON; the key is also the animation name (see itemAnim). */
  anims: { muzzleFlash: "fx/muzzle_flash", hitSpark: "fx/hit_spark", explosion: "fx/explosion", laserHit: "fx/laser_hit", coinSpin: "coin_spin" },
  beam: "proj/laser_segment",
  pickups: { coin: "coin_spin_00", energy: "world/energy_crystal", heart: "world/health_heart", powder_7oh: "world/powder_7oh", powder_mgm15: "world/powder_mgm15" },
  chests: { closed: "icon/chest_closed", open: "icon/chest_open", rareClosed: "icon/chest_rare_closed", rareOpen: "icon/chest_rare_open" },
} as const;

/** Animation key for an items-atlas animation. */
export const itemAnim = (name: string): string => `items:${name}`;

/** Texture key of the UI atlas. */
export const UI_ATLAS = "ui.atlas";

/** Characters come from the characters registry, so adding one there is enough. */
const characters: Record<string, AssetEntry> = Object.fromEntries(
  CHARACTERS.map((c) => [
    c.sheet.key,
    {
      path: c.sheet.url,
      kind: "spritesheet",
      frame: { frameWidth: c.sheet.frameWidth, frameHeight: c.sheet.frameHeight },
      placeholder: ph("humanoid", FRAME, FRAME, 0x8b5cf6, 0xf5f3ff),
    } satisfies AssetEntry,
  ]),
);

/**
 * Enemy sheets come from the enemies registry (sprite.url). An enemy with no
 * sheet, or whose sheet is missing, is drawn by placeholders/enemies.ts.
 */
const enemies: Record<string, AssetEntry> = Object.fromEntries(
  ENEMIES.filter((e) => e.sprite.url !== null).map((e) => [
    e.sprite.key,
    { path: e.sprite.url, kind: "spritesheet", frame: { frameWidth: e.sprite.frameWidth, frameHeight: e.sprite.frameHeight } } satisfies AssetEntry,
  ]),
);

/** Boss sheets come from the bosses registry. A missing sheet is drawn by placeholders/boss.ts. */
const bosses: Record<string, AssetEntry> = Object.fromEntries(
  BOSSES.map((b) => [b.sprite.key, { path: b.sprite.url, kind: "spritesheet", frame: { frameWidth: b.sprite.frameWidth, frameHeight: b.sprite.frameHeight } } satisfies AssetEntry]),
);

/** One atlas per theme, from the themes registry. */
const tiles: Record<string, AssetEntry> = Object.fromEntries(
  Object.values(THEMES).map((t) => [t.atlasKey, { path: t.image, json: t.json, kind: "atlas", filter: "nearest", required: true } satisfies AssetEntry]),
);

export const ASSET_MANIFEST = {
  characters,
  tiles,
  ui: {
    [UI_ATLAS]: { path: at("ui/ui_atlas.png"), json: at("ui/ui_atlas.json"), kind: "atlas", filter: "nearest", required: true },
  },
  enemies,
  boss: bosses,
  vendor: {
    // The Dark Web Vendor: 128px frames, 6 columns (frame numbers in vendor/stock.ts).
    [VENDOR_SPRITE.key]: { path: at("vendor/vendor.png"), kind: "spritesheet", frame: { frameWidth: VENDOR_SPRITE.frame, frameHeight: VENDOR_SPRITE.frame }, placeholder: ph("humanoid", FRAME, FRAME, 0x4c1d95, 0xd8b4fe) },
  },
  /** Weapons, projectiles, effects, pickups and chests: one atlas, frame names in ITEM_FRAMES below. */
  items: {
    [ITEMS_ATLAS]: { path: at("items/items_atlas.png"), json: at("items/items_atlas.json"), kind: "atlas", filter: "linear", required: true },
  },
  props: {
    "pickup.portal": { path: at("items/portal.png"), placeholder: ph("portal", 112, 112, 0x7c3aed, 0xc4b5fd) },
  },
  /** Sound effects: paths get filled in when sound arrives. null = silent. */
  sfx: {
    "sfx.shoot": { path: null, kind: "audio" },
    "sfx.hit": { path: null, kind: "audio" },
    "sfx.pickup": { path: null, kind: "audio" },
  },
} satisfies Record<string, Record<string, AssetEntry>>;

/** Every entry as a flat list of [key, entry]. */
export function allAssets(): [string, AssetEntry][] {
  return Object.values(ASSET_MANIFEST).flatMap((group) => Object.entries(group as Record<string, AssetEntry>));
}
