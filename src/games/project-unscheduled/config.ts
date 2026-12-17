/**
 * Global tunables for the shooter. Plain data only: this file is imported by
 * the route (for the page title), so it must never import Phaser.
 */

export const GAME_TITLE = "PROJECT: UNSCHEDULED";
export const GAME_SUBTITLE = "Federal Forces vs. The Waffle Resistance";

/** The two sides. Use these names in any on-screen text. */
export const FACTIONS = { player: "The Waffle Resistance", enemy: "Federal Forces" } as const;

/** Every static file of this game lives under this folder in public/. */
export const ASSET_ROOT = "/game/project-unscheduled";

/** Size of one dungeon tile in world pixels. */
export const TILE = 64;

/** Size of one character sheet frame in pixels. */
export const FRAME = 128;

/** World scale of a 128px character frame (0.85 ≈ 100px tall, about 1.5 tiles). */
export const CHARACTER_SCALE = 0.85;

/**
 * Character "speed" stats were written for 32px tiles. This converts them to
 * world pixels per second so 150 still feels like 150 on the 64px grid.
 */
export const SPEED_SCALE = TILE / 32;

/** Camera follow smoothing (0 = never catches up, 1 = locked). */
export const CAMERA_LERP = 0.12;

/** How quickly the player reaches top speed, per second (higher = snappier). */
export const PLAYER_ACCEL = 12;

/** Tiles visible across the screen on phones (11-15 looks right). */
export const PHONE_TILES_ACROSS = 12;
/** Tiles visible across the screen on desktop (18-22 looks right). */
export const DESKTOP_TILES_ACROSS = 20;
/** Never show fewer than this many tiles top to bottom (short, wide windows zoom out). */
export const MIN_TILES_DOWN = 9;
/** Viewports narrower than this are treated as phones. */
export const PHONE_MAX_WIDTH = 700;

/**
 * The cartoon look (scenes/look.ts, cartoon/). Shadow widths are a share of the sprite's width.
 * The outline is a crisp black contour in world pixels. Cel gains are shadow, mid and highlight
 * from an upper-left light (highlightAt / midAt split that light into three bands). Parallax
 * factors are how far the two backdrops lag behind the camera. Particles are cut to
 * phoneParticleShare on phones; the outline is cheap enough to keep.
 */
export const LOOK = {
  vignette: 0.5,
  overlayDepth: 400000,
  mistAlpha: 0.07,
  phoneParticleShare: 0.5,
  shadow: { character: 0.5, pickup: 0.75, maxWidth: 190 },
  outline: { color: 0x000000, px: 2 },
  cel: { gains: [0.7, 0.96, 1.16], highlightAt: 0.68, midAt: 0.4 },
  parallax: { far: 0.15, near: 0.35 },
} as const;

/** Revive (extra life) tuning. */
export const REVIVE_INVULN_MS = 2000;
export const REVIVE_BURST_RADIUS = TILE * 5;

/** Destructible props (crates, barrels). */
export const PROP_HP = 3;
/** damage = to the player; enemyDamage = to enemies caught in it. */
export const BARREL_BLAST = { radius: TILE * 1.75, damage: 2, enemyDamage: 8 } as const;

/** World scale of item art (weapons, projectiles, pickups): drawn for a 256px character, so half the character scale. */
export const ITEM_SCALE = CHARACTER_SCALE * 0.5;
/** Where the hand is: this fraction of the character's height above the feet. */
export const HAND_HEIGHT = 0.38;
/** Bullets fly at hand height: walls are tested this far below the bullet sprite, at ground level. */
export const BULLET_HEIGHT = HAND_HEIGHT * FRAME * CHARACTER_SCALE;

/** Auto-aim snaps to the nearest enemy in sight within this many tiles. */
export const AUTO_AIM_TILES = 7;
/** Invulnerable time after taking a hit. */
export const HIT_INVULN_MS = 800;
/** Armor comes back 1 point every interval once this long has passed without damage. */
export const ARMOR_REGEN_DELAY_MS = 3000;
export const ARMOR_REGEN_INTERVAL_MS = 1000;
/** Coins fly to the player from this many tiles away. */
export const COIN_MAGNET_TILES = 2;
/** Energy from one crystal: a random whole number in this range. */
export const ENERGY_CRYSTAL: [number, number] = [10, 20];
/**
 * Energy is meant to be easy to keep: it comes back slowly whenever the room is clear or nothing
 * has been fired for quietMs, and the HUD warns at lowShare of the pool.
 */
export const ENERGY_REGEN = { perSec: 5, quietMs: 3000, lowShare: 0.25 } as const;
/** No character starts with a smaller energy pool than this. */
export const MIN_MAX_ENERGY = 250;
/** Energy crystals that burst out on every room clear, and from every broken crate or barrel. */
export const ENERGY_DROPS = { roomClear: 4, brokenProp: 1 } as const;

/** Dark Web Vendor visits. */
export const VENDOR = {
  /** A visit is rolled every so often while a map is being played (the map's vendorChance decides if he comes). */
  intervalMs: [60_000, 120_000] as [number, number],
  /** Most visits on one map: a random whole number in this range. */
  maxPerMap: [1, 2] as [number, number],
  /** He leaves after this long, or once everything is sold. */
  stayMs: 90_000,
  items: 3,
  /** Chance that an item is a refill instead of a weapon. */
  refillChance: 0.2,
  refillPrice: { health: 25, energy: 15 },
  /** A map with a guaranteed vendor gets him this soon after it starts. */
  guaranteedDelayMs: 1500,
} as const;

/** Chests: what each tier holds besides its weapon, and how the rare chest art is tinted. */
export const CHEST = {
  /** Chance that a chest room's chest is silver (otherwise gold). */
  silverChance: 0.7,
  coins: { wood: [2, 4], silver: [3, 6], gold: [6, 10], boss: [10, 16] },
  energy: { wood: [0, 1], silver: [1, 2], gold: [2, 3], boss: [3, 4] },
  /** Gold and boss chests also hold a heart. */
  heart: { wood: false, silver: false, gold: true, boss: true },
  tint: { wood: 0xffffff, silver: 0xc3ccd9, gold: 0xffd84a, boss: 0xb46bff },
} as const;

/** Cheese Wall: how wide it is, how far in front of the player it rises, and how close a bullet must come to be stopped. */
export const CHEESE_WALL = { widthTiles: 3, aheadTiles: 1.2, thickness: 16 } as const;
/** The game freezes for this long on a critical hit. */
export const HIT_STOP_MS = 40;
/** The "kill" voice plays on every Nth kill, and never more often than the gap. */
export const KILL_VOICE = { every: 5, minGapMs: 4000 } as const;

/** Buff cards offered at each portal. */
export const BUFF_CHOICES = 3;
/** Blast radius of a bullet that explodes through the Explosive Ends buff. */
export const BUFF_BLAST_RADIUS = TILE * 0.9;

/** Debug switches. Flip by hand while developing. */
export const DEBUG = {
  /** Draw arcade physics bodies. */
  physics: false,
  /** Print each room's type on the floor. */
  roomLabels: false,
};

/** True when the page was opened with ?dev=1 (dev panel + test hotkeys). */
export function isDevMode(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("dev") === "1";
}
