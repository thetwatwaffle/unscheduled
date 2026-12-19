/**
 * THE one list of every asset the game uses: key -> optional file path.
 *
 * At boot the game tries to load each path. If an image is missing, or its
 * path is null, a clean placeholder is drawn at runtime under the same key
 * (see placeholders/). So real art is swapped in by dropping a file at the
 * listed path under public/ — no code change needed.
 *
 * Everything lives under public/game/project-unscheduled/: characters/,
 * tiles_v2/<theme>/, tiles_v2_animated/, ui/, items/, and (planned) enemies/, boss/, vendor/, sfx/.
 *
 * Tile, UI and item atlases are the exception: they are real art with a JSON that
 * the map builder depends on, so they are required and have no placeholder.
 */
import { BOSSES } from "./bosses";
import { CHARACTERS } from "./characters";
import { ASSET_ROOT, FRAME } from "./config";
import { ANIMATED_ATLAS, PARTICLES_ATLAS } from "./dungeon/animatedProps";
import { ENEMIES } from "./enemies";
import { SUMMONS } from "./summons";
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
  /** "nearest" keeps chunky 8-bit art sharp. Characters omit it and stay smooth. */
  filter?: "nearest" | "linear";
  /** The game cannot run without it: boot stops with a message if it fails to load. */
  required?: boolean;
  /** What to draw when there is no file. Audio has none: missing sound is silence. */
  placeholder?: PlaceholderSpec;
}

const ph = (shape: PlaceholderShape, w: number, h: number, color: number, accent: number): PlaceholderSpec => ({ shape, w, h, color, accent });
const at = (path: string) => `${ASSET_ROOT}/${path}`;

/** Texture key of the main items atlas. */
export const ITEMS_ATLAS = "items";
/** The other item atlases: signature weapons, loot-box weapons and boss / rare weapons. Same frame naming. */
export const ITEMS_SIGNATURE_ATLAS = "items.signature";
export const ITEMS_LOOTBOX_ATLAS = "items.lootbox";
export const ITEMS_BOSS_RARE_ATLAS = "items.bossRare";
/** Portraits, HUD heads, stat icons and perk icons. */
export const UI_V2_ATLAS = "ui.v2";

/** Single images that stand in for item frames (art delivered outside an atlas): frame name -> file. */
export const ITEM_EXTRA_IMAGES: Record<string, string> = {
  "icon/ghillie_sniper_rifle": "items/extra/ghillie_sniper_rifle_icon.png",
  "inhand/ghillie_sniper_rifle": "items/extra/ghillie_sniper_rifle_inhand.png",
};
const extraKey = (frame: string) => `items.extra:${frame}`;

/** Which texture holds an item frame. Filled once at boot from every item atlas (frame names never clash). */
const frameTexture = new Map<string, string>();
export function registerItemFrame(frame: string, texture: string): void {
  if (!frameTexture.has(frame)) frameTexture.set(frame, texture);
}
/** Texture key for an item frame (icon/<id>, inhand/<id>, proj/<type>, fx...). */
export const itemTex = (frame: string): string => frameTexture.get(frame) ?? ITEMS_ATLAS;
export const hasItemFrame = (frame: string): boolean => frameTexture.has(frame);

/**
 * Frame names inside the items atlas. Weapons use icon/<id>, inhand/<id> and
 * proj/<type> straight from weapons.ts; everything else is named here.
 */
export const ITEM_FRAMES = {
  /** Animations declared in the atlas JSON; the key is also the animation name (see itemAnim). */
  anims: { muzzleFlash: "fx/muzzle_flash", hitSpark: "fx/hit_spark", explosion: "fx/explosion", laserHit: "fx/laser_hit", coinSpin: "coin_spin" },
  beam: "proj/laser_segment",
  pickups: {
    coin: "coin_spin_00", energy: "world/energy_crystal", heart: "world/health_heart", powder_7oh: "world/powder_7oh", powder_mgm15: "world/powder_mgm15",
    ammo_crate: "world/ammo_crate", armor_shard: "world/armor_shard", mystery_capsule: "world/mystery_capsule", vendor_keycard: "world/vendor_keycard",
  },
  /** Pickups that play an animation while they lie there. */
  pickupAnims: { mystery_capsule: "pickup/mystery_capsule_bounce" } as Record<string, string>,
  /** The Dark Web Vendor's merchandise crate: a 6-frame open animation; the last frame stays up. */
  vendorCrate: { closed: "chest/vendor_crate_open_00", open: "chest/vendor_crate_open", iconClosed: "icon/vendor_crate_closed" },
  chests: { closed: "icon/chest_closed", open: "icon/chest_open", rareClosed: "icon/chest_rare_closed", rareOpen: "icon/chest_rare_open" },
} as const;

/** Animation key for an items-atlas animation. */
export const itemAnim = (name: string): string => `items:${name}`;

/** Texture key of the UI atlas. */
/** The cartoon HUD kit (see data/packs/ui_cartoon.md): bars, buttons, panels, minimap pieces. */
export const UI_ATLAS = "ui.cartoon";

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
    { path: e.sprite.url, kind: "spritesheet", frame: { frameWidth: e.sprite.frameWidth, frameHeight: e.sprite.frameHeight }, filter: "nearest" } satisfies AssetEntry,
  ]),
);

/** Boss sheets come from the bosses registry. A missing sheet is drawn by placeholders/boss.ts. */
const bosses: Record<string, AssetEntry> = Object.fromEntries(
  BOSSES.map((b) => [b.sprite.key, { path: b.sprite.url, kind: "spritesheet", frame: { frameWidth: b.sprite.frameWidth, frameHeight: b.sprite.frameHeight }, filter: "nearest" } satisfies AssetEntry]),
);

/** Summon and cloud sheets, from the summons registry. */
const summons: Record<string, AssetEntry> = Object.fromEntries(
  SUMMONS.map((s) => [s.key, { path: s.url, kind: "spritesheet", frame: { frameWidth: s.frameSize, frameHeight: s.frameSize }, filter: "nearest", placeholder: ph("blob", s.frameSize, s.frameSize, 0x4c1d95, 0xd8b4fe) } satisfies AssetEntry]),
);

/** One atlas per theme, from the themes registry. */
const tiles: Record<string, AssetEntry> = Object.fromEntries(
  Object.values(THEMES).map((t) => [t.atlasKey, { path: t.image, json: t.json, kind: "atlas", filter: "nearest", required: true } satisfies AssetEntry]),
);

export const ASSET_MANIFEST = {
  characters,
  tiles,
  /** Animated and breakable props, and the ambient particles (see data/packs/tiles_v2_animated.md and tiles_v2.md). Optional: without them props stand still. */
  tilesExtra: {
    [ANIMATED_ATLAS]: { path: at("tiles_v2_animated/tiles_v2_animated_atlas.png"), json: at("tiles_v2_animated/tiles_v2_animated_atlas.json"), kind: "atlas", filter: "nearest" },
    [PARTICLES_ATLAS]: { path: at("tiles_v2/particles/particles_atlas.png"), json: at("tiles_v2/particles/particles_atlas.json"), kind: "atlas", filter: "nearest" },
  },
  ui: {
    [UI_ATLAS]: { path: at("ui_cartoon/ui_cartoon_atlas.png"), json: at("ui_cartoon/ui_cartoon_atlas.json"), kind: "atlas", filter: "nearest", required: true },
  },
  enemies,
  boss: bosses,
  vendor: {
    // The Dark Web Vendor: 128px frames, 6 columns (frame numbers in vendor/stock.ts).
    [VENDOR_SPRITE.key]: { path: at("vendor/vendor.png"), kind: "spritesheet", frame: { frameWidth: VENDOR_SPRITE.frame, frameHeight: VENDOR_SPRITE.frame }, filter: "nearest", placeholder: ph("humanoid", FRAME, FRAME, 0x4c1d95, 0xd8b4fe) },
  },
  /** Weapons, projectiles, effects, pickups and chests: one atlas, frame names in ITEM_FRAMES below. */
  items: {
    [ITEMS_ATLAS]: { path: at("items/items_atlas.png"), json: at("items/items_atlas.json"), kind: "atlas", filter: "nearest", required: true },
    [ITEMS_SIGNATURE_ATLAS]: { path: at("items/items_signature_atlas.png"), json: at("items/items_signature_atlas.json"), kind: "atlas", filter: "nearest", required: true },
    [ITEMS_LOOTBOX_ATLAS]: { path: at("items_lootbox/items_lootbox_atlas.png"), json: at("items_lootbox/items_lootbox_atlas.json"), kind: "atlas", filter: "nearest", required: true },
    [ITEMS_BOSS_RARE_ATLAS]: { path: at("items_boss_rare/items_boss_rare_atlas.png"), json: at("items_boss_rare/items_boss_rare_atlas.json"), kind: "atlas", filter: "nearest", required: true },
    ...Object.fromEntries(Object.entries(ITEM_EXTRA_IMAGES).map(([frame, file]) => [extraKey(frame), { path: at(file), filter: "nearest", placeholder: ph("bullet", 96, 32, 0x334155, 0xe2e8f0) } satisfies AssetEntry])),
  },
  summons,
  /** Enemy combat effects (see data/packs/enemy_fx.md). Optional: without it the drawn puffs are used. */
  enemyFx: {
    "enemy.fx": { path: at("enemies/fx/enemy_fx_atlas.png"), json: at("enemies/fx/enemy_fx_atlas.json"), kind: "atlas", filter: "nearest" },
  },
  uiV2: {
    [UI_V2_ATLAS]: { path: at("ui_v2/ui_v2_atlas.png"), json: at("ui_v2/ui_v2_atlas.json"), kind: "atlas", filter: "nearest", required: true },
  },
  props: {
    // No portal art yet: drawn in code. Set a path here when the file exists.
    "pickup.portal": { path: null, placeholder: ph("portal", 112, 112, 0x7c3aed, 0xc4b5fd) },
  },
  /** Sound effects: paths get filled in when sound arrives. null = silent. */
  sfx: {
    "sfx.shoot": { path: null, kind: "audio" },
    "sfx.hit": { path: null, kind: "audio" },
    "sfx.pickup": { path: null, kind: "audio" },
  },
} satisfies Record<string, Record<string, AssetEntry>>;

/** Every atlas that holds item frames, in lookup order. */
export const ITEM_ATLASES: string[] = [ITEMS_ATLAS, ITEMS_SIGNATURE_ATLAS, ITEMS_LOOTBOX_ATLAS, ITEMS_BOSS_RARE_ATLAS];

/** One-shot effects whose art is anchored somewhere other than its centre: animation name prefix -> origin. */
export const FX_ORIGINS: [string, number, number][] = [
  // Loot-box muzzle flashes sit with their left-middle on the muzzle.
  ["fx/muzzle_flash_cryo", 0.02, 0.5], ["fx/muzzle_flash_fire", 0.02, 0.5], ["fx/muzzle_flash_purple", 0.02, 0.5],
];
/** [frame name, texture key] of every single-image item frame. */
export const itemExtraImages = (): [string, string][] => Object.keys(ITEM_EXTRA_IMAGES).map((frame) => [frame, extraKey(frame)]);

/** Every entry as a flat list of [key, entry]. */
export function allAssets(): [string, AssetEntry][] {
  return Object.values(ASSET_MANIFEST).flatMap((group) => Object.entries(group as Record<string, AssetEntry>));
}
