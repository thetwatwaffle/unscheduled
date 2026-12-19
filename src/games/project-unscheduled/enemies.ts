/**
 * Enemy registry: every enemy type is ONE entry in ENEMIES. To add an enemy,
 * append an entry (and, when its art exists, drop the sheet in
 * the private game-assets storage area, project-unscheduled/enemies/<id>.png and set sprite.url).
 * A new entry only needs code when it wants a brand-new behavior: write one
 * file in behaviors/ and add one line to behaviors/index.ts. No Phaser here.
 *
 * SHEET FORMAT (the standard for every enemy sheet): 128x128 frames, 16 columns,
 * frames packed left to right, top to bottom. `sprite.anims` maps an animation
 * key to { start, frames, fps, loop }: the first frame number, how many frames,
 * the speed, and whether it repeats. Keys are <name>_<dir>:
 *   idle_<dir>, run_<dir>            8 directions: S, SE, E, NE, N, NW, W, SW
 *   attack_<dir> (optional)          played once when firing
 *   hit_<dir4> (optional)            S, E, N, W
 *   death_<dir> or death (optional)  played once on death, then the body fades
 * A key may be given in 8 directions, 4 directions (diagonals snap) or with no
 * direction at all. `dirAnims` below writes the 8 keys for a block of frames
 * stored in direction order. An enemy with no sheet (url null) is drawn as a
 * placeholder from sprite.placeholder (see placeholders/enemies.ts).
 *
 * Units: speed uses the same stat as characters (150 = a normal run). Ranges
 * in behaviorParams are tiles. Projectile speed and blast radius are world pixels.
 */
import { ASSET_ROOT, CHARACTER_SCALE, FACTIONS, FRAME } from "./config";
import manifest from "./data/roster_manifest.json";
import { DIR8, snapDir4, type Dir8 } from "./directions";
import type { WeaponRarity } from "./weapons";

/** durations (optional) = how long each frame shows, in ms, one per frame; it replaces the flat fps. */
export interface SheetAnim { start: number; frames: number; fps: number; loop: boolean; durations?: number[] }

/** Which placeholder drawing to use while there is no sheet. */
export type EnemyShape = "agent" | "marksman" | "breacher" | "riot" | "turret" | "supervisor" | "k9" | "dog";

export interface EnemySprite {
  /** Texture key. */
  key: string;
  /** Sheet path under public/, or null to use the placeholder. */
  url: string | null;
  frameWidth: number;
  frameHeight: number;
  anims: Record<string, SheetAnim>;
  /** Feet line, 0-1 down the frame. */
  originY: number;
  scale: number;
  /** Frame of the attack animation (0-based) on which the shot leaves. Omit to fire as the animation starts. */
  fireFrame?: number;
  tint?: number;
  placeholder: { shape: EnemyShape; color: number; accent: number };
}

/** Numbers read by the behavior presets. Each preset uses only the ones it needs. */
export interface BehaviorParams {
  /** Distance the enemy likes to keep, in tiles. */
  preferredRange?: number;
  /** Backs away when the player is closer than this, in tiles. */
  minRange?: number;
  /** 1 = circles the player while in range. */
  strafe?: number;
  /** How fast it can turn to face the player, degrees per second. */
  turnRateDeg?: number;
  /** shotgunner: stands still this long after firing. */
  pauseMs?: number;
  /** charger */
  chargeRange?: number;
  chargeSpeed?: number;
  chargeWindupMs?: number;
  wallStunMs?: number;
  /** Any enemy with this blocks bullets coming from its front arc. */
  shieldArcDeg?: number;
  /** summoner */
  summonId?: string;
  summonCount?: number;
  summonCooldownMs?: number;
  maxAlive?: number;
  /** kamikaze: starts the fuse this close, in tiles. */
  triggerRange?: number;
  fuseMs?: number;
  /** Any enemy with this explodes when it dies (also hurts other enemies). */
  explodeRadius?: number;
  explodeDamage?: number;
  /** turret: every Nth burst is a ring of this many bullets (0 = never). */
  ringCount?: number;
  ringEvery?: number;
}

export interface EnemyAttack {
  /** Frame id in the items atlas, e.g. proj/bullet_small. */
  projectile: string;
  damage: number;
  speed: number;
  cooldownMs: number;
  /** Bullets per shot, fanned across spreadDeg. */
  count?: number;
  /** One bullet lands anywhere inside this cone (inaccuracy); several fan across it. */
  spreadDeg?: number;
  /** Shots per trigger pull, fired in quick succession. */
  burst?: number;
  /** Warning time before the shot (sniper laser). */
  telegraphMs?: number;
}

export interface EnemyDrops {
  coins: [number, number];
  /** Energy crystals dropped. */
  energy: [number, number];
  healthChance: number;
  weaponChance: number;
  weaponRarityMax: WeaponRarity;
}

export interface EnemySpawn {
  /** Level ids it appears in. Empty = every level. */
  levels: number[];
  /** Map numbers (1 = first map of the level). Omit for every map. */
  maps?: number[];
  /** First wave of a room it may appear in (1 = any wave). */
  minWave?: number;
  /** How often it is picked (higher = more). */
  weight: number;
  maxPerWave?: number;
  /** Wave budget points it uses up. */
  cost: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  faction: string;
  sprite: EnemySprite;
  hp: number;
  speed: number;
  /** Damage for touching the player (0 = harmless to touch). */
  contactDamage: number;
  /** 0 = pushed around freely, 1 = cannot be pushed. */
  knockbackResist: number;
  /** Name of a preset registered in behaviors/index.ts. */
  behavior: string;
  behaviorParams: BehaviorParams;
  attack?: EnemyAttack;
  drops: EnemyDrops;
  spawn: EnemySpawn;
}

/** Eight keys (<name>_S ... <name>_SW) for a block of frames stored in direction order. */
export function dirAnims(name: string, start: number, frames: number, fps: number, loop: boolean): Record<string, SheetAnim> {
  return Object.fromEntries(DIR8.map((dir, i) => [`${name}_${dir}`, { start: start + frames * i, frames, fps, loop }]));
}

const sheet = (id: string, anims: Record<string, SheetAnim>, placeholder: EnemySprite["placeholder"], fireFrame?: number, originY = 0.9766): EnemySprite =>
  ({ key: `enemy.${id}`, url: `${ASSET_ROOT}/enemies/${id}.png`, frameWidth: FRAME, frameHeight: FRAME, anims, originY, scale: CHARACTER_SCALE, placeholder, ...(fireFrame === undefined ? {} : { fireFrame }) });

/** A sheet's animations as listed in data/roster_manifest.json. */
const manifestAnims = (id: string): Record<string, SheetAnim> =>
  (manifest.enemies as unknown as Record<string, { anims: Record<string, SheetAnim> }>)[id]?.anims ?? {};

/** Placeholder-only sprite: a 96px drawing, no sheet yet. */
const stand = (id: string, shape: EnemyShape, accent: number, scale = 0.8, color = 0x16213a): EnemySprite =>
  ({ key: `enemy.${id}`, url: null, frameWidth: 96, frameHeight: 96, anims: {}, originY: 0.92, scale, placeholder: { shape, color, accent } });

const NAVY = 0x16213a;
const grunt: EnemyDrops = { coins: [1, 3], energy: [1, 2], healthChance: 0.04, weaponChance: 0.03, weaponRarityMax: "uncommon" };
const elite: EnemyDrops = { coins: [3, 6], energy: [2, 3], healthChance: 0.08, weaponChance: 0.08, weaponRarityMax: "rare" };
const F = FACTIONS.enemy;

export const ENEMIES: EnemyDef[] = [
  {
    id: "field_agent", name: "Field Agent", faction: F,
    // Real art: the "Pistol Grunt" sheet. The pistol is drawn into the sprite.
    sprite: sheet("field_agent", {
      ...dirAnims("attack", 0, 3, 12, false),
      ...dirAnims("death", 24, 4, 9, false),
      ...dirAnims("idle", 56, 4, 6, true),
      ...dirAnims("run", 88, 6, 12, true),
    }, { shape: "agent", color: NAVY, accent: 0xfacc15 }, 1),
    hp: 10, speed: 95, contactDamage: 0, knockbackResist: 0,
    behavior: "shooter", behaviorParams: { preferredRange: 4, minRange: 2, strafe: 1 },
    attack: { projectile: "proj/bullet_small", damage: 1, speed: 420, cooldownMs: 1400, spreadDeg: 10 },
    drops: grunt, spawn: { levels: [], weight: 10, cost: 1 },
  },
  {
    // Real art from the roster pack: the pellets leave on attack frame 1; the death animation ends on its corpse frame (3).
    id: "shotgun_agent", name: "Shotgun Agent", faction: F, sprite: sheet("shotgun_agent", manifestAnims("shotgun_agent"), { shape: "agent", color: NAVY, accent: 0xf97316 }, 1),
    hp: 14, speed: 100, contactDamage: 0, knockbackResist: 0.1,
    behavior: "shotgunner", behaviorParams: { preferredRange: 3, pauseMs: 900 },
    attack: { projectile: "proj/pellet", damage: 1, speed: 380, cooldownMs: 1800, count: 6, spreadDeg: 30 },
    drops: grunt, spawn: { levels: [], weight: 6, cost: 2 },
  },
  {
    id: "marksman", name: "Marksman", faction: F, sprite: stand("marksman", "marksman", 0xef4444),
    hp: 8, speed: 80, contactDamage: 0, knockbackResist: 0,
    behavior: "sniper", behaviorParams: { preferredRange: 8, minRange: 4 },
    attack: { projectile: "proj/sniper_tracer", damage: 3, speed: 1100, cooldownMs: 2600, telegraphMs: 900 },
    drops: elite, spawn: { levels: [], minWave: 2, weight: 3, cost: 3 },
  },
  {
    id: "breacher", name: "Breacher", faction: F, sprite: stand("breacher", "breacher", 0x9ca3af, 0.88),
    hp: 18, speed: 85, contactDamage: 2, knockbackResist: 0.5,
    behavior: "charger", behaviorParams: { chargeRange: 6, chargeSpeed: 430, chargeWindupMs: 600, wallStunMs: 1000 },
    drops: grunt, spawn: { levels: [], weight: 4, cost: 2 },
  },
  {
    id: "riot_agent", name: "Riot Agent", faction: F, sprite: stand("riot_agent", "riot", 0x60a5fa, 0.88),
    hp: 20, speed: 55, contactDamage: 0, knockbackResist: 0.7,
    behavior: "shieldBearer", behaviorParams: { preferredRange: 2.5, shieldArcDeg: 120, turnRateDeg: 90 },
    attack: { projectile: "proj/bullet_small", damage: 1, speed: 380, cooldownMs: 1500, spreadDeg: 8 },
    drops: elite, spawn: { levels: [], weight: 4, cost: 3 },
  },
  {
    id: "sentry_turret", name: "Sentry Turret", faction: F, sprite: stand("sentry_turret", "turret", 0xf87171, 0.8, 0x475569),
    hp: 16, speed: 0, contactDamage: 0, knockbackResist: 1,
    behavior: "turret", behaviorParams: { turnRateDeg: 140 },
    attack: { projectile: "proj/bullet_small", damage: 1, speed: 440, cooldownMs: 2000, burst: 3, spreadDeg: 4 },
    drops: grunt, spawn: { levels: [], weight: 3, cost: 2 },
  },
  {
    id: "field_supervisor", name: "Field Supervisor", faction: F, sprite: stand("field_supervisor", "supervisor", 0xf8fafc),
    hp: 16, speed: 85, contactDamage: 0, knockbackResist: 0.2,
    behavior: "summoner", behaviorParams: { preferredRange: 7, minRange: 4, summonId: "field_agent", summonCount: 2, summonCooldownMs: 6000, maxAlive: 4 },
    drops: elite, spawn: { levels: [], weight: 2, maxPerWave: 1, cost: 4 },
  },
  {
    id: "drone_k9", name: "K9 Drone", faction: F, sprite: stand("drone_k9", "k9", 0xef4444, 0.7, 0x374151),
    hp: 5, speed: 170, contactDamage: 0, knockbackResist: 0,
    behavior: "kamikaze", behaviorParams: { triggerRange: 1.5, fuseMs: 700, explodeRadius: 100, explodeDamage: 3 },
    drops: { ...grunt, coins: [0, 2] }, spawn: { levels: [], weight: 5, cost: 1 },
  },
  {
    id: "sniffer_dog", name: "Sniffer Dog", faction: F, sprite: stand("sniffer_dog", "dog", 0xfacc15, 0.7, 0x4b3621),
    hp: 5, speed: 185, contactDamage: 1, knockbackResist: 0,
    behavior: "chaser", behaviorParams: {},
    drops: { ...grunt, coins: [0, 2] }, spawn: { levels: [], weight: 4, cost: 1 },
  },
];

export function getEnemy(id: string): EnemyDef | undefined {
  return ENEMIES.find((e) => e.id === id);
}

/** True when the enemy has its own sheet (otherwise it is drawn as a placeholder). */
export const hasSheet = (def: EnemyDef): boolean => def.sprite.url !== null && Object.keys(def.sprite.anims).length > 0;

/** Animation key (in the game's animation list) for a sheet animation key. */
export const enemyAnimId = (def: EnemyDef, key: string): string => `${def.id}:${key}`;

/** The sheet animation key for a name and facing: 8-way, then 4-way, then undirected. Null when the sheet has none. */
export function resolveEnemyAnim(def: EnemyDef, name: string, dir: Dir8): string | null {
  for (const key of [`${name}_${dir}`, `${name}_${snapDir4(dir)}`, name]) if (def.sprite.anims[key]) return key;
  return null;
}
