/**
 * Weapon registry: every weapon is ONE entry below. To add a weapon, add its
 * icon/<id> and inhand/<id> frames (and a proj/<type> frame for a new
 * projectile) to the items atlas, then append an entry. No Phaser here.
 *
 * Positions (grip, muzzle, tip) are pixels in the in-hand frame, which is
 * drawn pointing right. Speeds, reach, range and radii are world pixels.
 */

export type WeaponRarity = "common" | "uncommon" | "rare" | "epic" | "legendary";
export type ChestTier = "wood" | "silver" | "gold" | "boss";
interface Point { x: number; y: number }

export interface ProjectileDef {
  /** Frame id: the art is proj/<type> in the items atlas. */
  type: string;
  speed: number;
  /** Projectiles per shot, fanned across spreadDeg. */
  count: number;
  /** Extra enemies a projectile passes through. */
  pierce: number;
  /** Wall bounces before it breaks. */
  bounce: number;
  /** Area damage radius on impact (0 = none). */
  explodeRadius: number;
  /** Push applied to what it hits, in px/s. */
  knockback: number;
  /** Stays stuck in a wall for a moment instead of vanishing. */
  sticks: boolean;
  /** A continuous beam instead of flying projectiles: damage is dealt every fireRateMs. */
  beam: boolean;
  /** How far it flies before fading (omit for "until it hits something"). */
  range?: number;
  /** Items animation it plays while flying (a spinning star); its first frame is the art. */
  anim?: string;
  /** Leaves this floor hazard (hazards.ts) where it lands. */
  puddle?: string;
}

/**
 * What happens when a weapon hits. Reusable and data-driven:
 * chain = the hit jumps on to more enemies; status = puts a status effect (combat/status.ts) on the target,
 * at most once per cooldownMs; nthShotCrit = every Nth shot hits for mult x damage with a marker;
 * orbitHits = every Nth projectile circles what it hits and hits it again.
 */
export type OnHit =
  | { kind: "chain"; targets: number; damageMult: number; rangePx: number; art: string; sound?: string }
  | { kind: "status"; status: string; cooldownMs?: number; durationMs?: number; sound?: string }
  | { kind: "nthShotCrit"; every: number; mult: number; label: string; sound?: string }
  | { kind: "orbitHits"; every: number; hits: number; intervalMs: number; radiusPx: number; sound?: string };

/** Extra art for a weapon; each is an items animation or frame name. */
export interface WeaponFx {
  /** One-shot effect where a projectile lands (default fx/hit_spark). */
  hit?: string;
  /** One-shot effect at the muzzle (default fx/muzzle_flash; null = none). */
  muzzle?: string | null;
  /** Beam segment art: a frame, or an animation whose frames are cycled (default proj/laser_segment). */
  beam?: string;
  /** Looping effect at the far end of a beam (default fx/laser_hit). */
  beamEnd?: string;
}

export interface MeleeDef {
  reachPx: number;
  arcDeg: number;
  deflectsBullets: boolean;
  stunMs: number;
  knockback: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  kind: "gun" | "melee";
  rarity: WeaponRarity;
  sprite: { inhand: string; icon: string; grip: Point; muzzle?: Point; tip?: Point };
  damage: number;
  energyCost: number;
  /** Milliseconds between shots or swings. */
  fireRateMs: number;
  spreadDeg: number;
  /** 0-1. A crit deals double damage. */
  critChance: number;
  projectile: ProjectileDef | null;
  melee?: MeleeDef;
  /** A character's own weapon: never in chests or at the vendor, and it cannot be dropped. */
  signature?: boolean;
  /** One trigger pull fires this many shots, gapMs apart. */
  burst?: { count: number; gapMs: number };
  /** Energy is charged on every Nth shot only (beams tick fast: a tiny drain). Default 1. */
  energyEvery?: number;
  /** The weapon aims itself at the nearest enemy in sight within its range. */
  autoTarget?: boolean;
  onHit?: OnHit[];
  fx?: WeaponFx;
  /** Shot sound: a key of the SFX manifest (default by kind). */
  sound?: string;
  /** Coin price at the in-run vendor. */
  price: number;
  dropSources: { chests: ChestTier[]; vendor: boolean; minLevel: number; weight: number };
}

/** Vendor price by rarity. */
export const RARITY_PRICE: Record<WeaponRarity, number> = { common: 15, uncommon: 30, rare: 50, epic: 80, legendary: 120 };
/** Text colour by rarity. */
export const RARITY_COLOR: Record<WeaponRarity, string> = { common: "#e5e7eb", uncommon: "#4ade80", rare: "#60a5fa", epic: "#c084fc", legendary: "#fbbf24" };

/** Where each rarity can be found unless an entry says otherwise. */
const DROPS: Record<WeaponRarity, WeaponDef["dropSources"]> = {
  common: { chests: ["wood", "silver"], vendor: true, minLevel: 0, weight: 10 },
  uncommon: { chests: ["silver", "gold"], vendor: true, minLevel: 0, weight: 7 },
  rare: { chests: ["gold"], vendor: true, minLevel: 1, weight: 4 },
  epic: { chests: ["gold", "boss"], vendor: true, minLevel: 1, weight: 2 },
  legendary: { chests: ["gold", "boss"], vendor: true, minLevel: 1, weight: 1 },
};

const perSec = (n: number) => Math.round(1000 / n);
const proj = (type: string, speed: number, extra: Partial<ProjectileDef> = {}): ProjectileDef =>
  ({ type, speed, count: 1, pierce: 0, bounce: 0, explodeRadius: 0, knockback: 120, sticks: false, beam: false, ...extra });

/** A signature weapon is found nowhere. */
const NO_DROPS: WeaponDef["dropSources"] = { chests: [], vendor: false, minLevel: 0, weight: 0 };

type Extras = Pick<WeaponDef, "signature" | "burst" | "energyEvery" | "autoTarget" | "onHit" | "fx" | "sound">;
interface Common extends Extras { id: string; name: string; rarity: WeaponRarity; grip: [number, number]; damage: number; perSec: number; crit?: number; price?: number; drops?: WeaponDef["dropSources"] }

const extras = (c: Common): Extras => ({
  ...(c.signature ? { signature: true } : {}), ...(c.burst ? { burst: c.burst } : {}), ...(c.energyEvery ? { energyEvery: c.energyEvery } : {}),
  ...(c.autoTarget ? { autoTarget: true } : {}), ...(c.onHit ? { onHit: c.onHit } : {}), ...(c.fx ? { fx: c.fx } : {}), ...(c.sound ? { sound: c.sound } : {}),
});
const drops = (c: Common): WeaponDef["dropSources"] => (c.signature ? NO_DROPS : c.drops ?? DROPS[c.rarity]);

function gun(c: Common & { muzzle: [number, number]; energy: number; spread: number; projectile: ProjectileDef }): WeaponDef {
  return {
    ...extras(c),
    id: c.id, name: c.name, kind: "gun", rarity: c.rarity,
    sprite: { inhand: `inhand/${c.id}`, icon: `icon/${c.id}`, grip: { x: c.grip[0], y: c.grip[1] }, muzzle: { x: c.muzzle[0], y: c.muzzle[1] } },
    damage: c.damage, energyCost: c.energy, fireRateMs: perSec(c.perSec), spreadDeg: c.spread, critChance: c.crit ?? 0.05,
    projectile: c.projectile, price: c.price ?? RARITY_PRICE[c.rarity], dropSources: drops(c),
  };
}

function melee(c: Common & { tip: [number, number]; reach: number; arc?: number; knockback?: number; stunMs?: number; deflects?: boolean }): WeaponDef {
  return {
    ...extras(c),
    id: c.id, name: c.name, kind: "melee", rarity: c.rarity,
    sprite: { inhand: `inhand/${c.id}`, icon: `icon/${c.id}`, grip: { x: c.grip[0], y: c.grip[1] }, tip: { x: c.tip[0], y: c.tip[1] } },
    // Melee never costs energy.
    damage: c.damage, energyCost: 0, fireRateMs: perSec(c.perSec), spreadDeg: 0, critChance: c.crit ?? 0.08,
    projectile: null,
    melee: { reachPx: c.reach, arcDeg: c.arc ?? 120, deflectsBullets: c.deflects ?? false, stunMs: c.stunMs ?? 0, knockback: c.knockback ?? 260 },
    price: c.price ?? RARITY_PRICE[c.rarity], dropSources: drops(c),
  };
}

export const WEAPONS: WeaponDef[] = [
  // ---- Guns ----
  gun({ id: "pistol", name: "Pocket Pistol", rarity: "common", grip: [14, 36], muzzle: [64, 14], damage: 3, perSec: 4, energy: 0, spread: 4, crit: 0.05, projectile: proj("bullet", 900) }),
  gun({ id: "smg", name: "Buzz SMG", rarity: "common", grip: [14, 41], muzzle: [82, 17], damage: 2, perSec: 10, energy: 1, energyEvery: 3, spread: 9, sound: "gun_smg", crit: 0.03, projectile: proj("bullet_small", 950, { knockback: 60 }) }),
  gun({ id: "shotgun", name: "Boom Stick Shotgun", rarity: "uncommon", grip: [13, 37], muzzle: [100, 16], damage: 3, perSec: 1.5, energy: 1, spread: 25, sound: "gun_shotgun", projectile: proj("pellet", 800, { count: 6, knockback: 180, range: 520 }) }),
  gun({ id: "assault_rifle", name: "Chonk AR", rarity: "uncommon", grip: [34, 38], muzzle: [106, 20], damage: 3, perSec: 8, energy: 1, energyEvery: 3, spread: 5, sound: "gun_smg", projectile: proj("rifle_round", 1000) }),
  gun({ id: "sniper", name: "Long Boi Sniper", rarity: "rare", grip: [27, 41], muzzle: [118, 27], damage: 12, perSec: 0.8, energy: 3, spread: 0, crit: 0.2, projectile: proj("sniper_tracer", 1500, { pierce: 3, knockback: 260 }) }),
  gun({ id: "rocket_launcher", name: "Party Rocket Launcher", rarity: "epic", grip: [35, 49], muzzle: [126, 25], damage: 20, perSec: 0.6, energy: 5, spread: 2, projectile: proj("rocket", 600, { explodeRadius: 80, knockback: 420 }) }),
  gun({ id: "laser_gun", name: "Purple Ray Gun", rarity: "rare", grip: [16, 42], muzzle: [84, 20], damage: 5, perSec: 6, energy: 2, spread: 0, projectile: proj("laser_segment", 0, { beam: true, knockback: 0, range: 900 }) }),
  gun({ id: "bubble_gun", name: "Bubble Popper", rarity: "common", grip: [22, 61], muzzle: [78, 43], damage: 2, perSec: 5, energy: 1, spread: 14, projectile: proj("bubble", 300, { bounce: 2, knockback: 40, range: 700 }) }),
  gun({ id: "fish_launcher", name: "Trout Cannon", rarity: "uncommon", grip: [12, 45], muzzle: [57, 25], damage: 6, perSec: 2, energy: 2, spread: 5, projectile: proj("fish", 650, { knockback: 220 }) }),
  gun({ id: "plunger_crossbow", name: "Plunger Crossbow", rarity: "uncommon", grip: [16, 40], muzzle: [100, 28], damage: 7, perSec: 1.2, energy: 1, spread: 1, crit: 0.1, projectile: proj("plunger", 850, { sticks: true, knockback: 200 }) }),
  gun({ id: "leaf_blower", name: "Leaf Blower Cannon", rarity: "rare", grip: [20, 50], muzzle: [102, 24], damage: 1, perSec: 12, energy: 1, spread: 22, crit: 0, projectile: proj("leaf", 700, { knockback: 520, range: 230 }) }),
  gun({ id: "disco_blaster", name: "Disco Ball Blaster", rarity: "legendary", grip: [18, 55], muzzle: [102, 30], damage: 4, perSec: 3, energy: 3, spread: 20, crit: 0.1, projectile: proj("disco_mini", 600, { count: 3, bounce: 1, knockback: 160 }) }),
  // ---- Signature weapons: one per character (characters.ts), never dropped or sold. Every number here is free to tune. ----
  // Twat Waffler: a hitscan beam that finds the nearest enemy itself and jumps on to one more for half damage.
  gun({ id: "waffle_laser", name: "Laser Beam Gun", rarity: "legendary", signature: true, grip: [21, 50], muzzle: [98, 23], damage: 3, perSec: 10, energy: 1, energyEvery: 5, spread: 0, crit: 0, autoTarget: true, sound: "gun_laser",
    onHit: [{ kind: "chain", targets: 1, damageMult: 0.5, rangePx: 240, art: "beam/chain_bolt", sound: "waffle_chain_zap" }],
    fx: { beam: "beam/waffle_laser", beamEnd: "fx/waffle_laser_hit" }, projectile: proj("laser_segment", 0, { beam: true, knockback: 0, range: 640 }) }),
  // S.Y.R.U.P.: a glob that leaves the target Sticky (slow + damage over time).
  gun({ id: "syrup_gun", name: "Syrup Gun", rarity: "legendary", signature: true, grip: [13, 71], muzzle: [94, 43], damage: 4, perSec: 2.5, energy: 0, spread: 4, sound: "gun_syrup",
    onHit: [{ kind: "status", status: "sticky", sound: "syrup_splat_slow" }], fx: { hit: "fx/syrup_splat" }, projectile: proj("syrup_glob", 560, { knockback: 60 }) }),
  // TRS Mad Scientist: 3-shot bursts; a hit confuses the enemy for 2 s, at most once every 30 s.
  gun({ id: "plasma_gun", name: "Green Plasma Gun", rarity: "legendary", signature: true, grip: [16, 51], muzzle: [90, 27], damage: 4, perSec: 1.6, energy: 1, spread: 5, burst: { count: 3, gapMs: 80 }, sound: "gun_plasma",
    onHit: [{ kind: "status", status: "confused", cooldownMs: 30000, sound: "plasma_confuse" }], fx: { hit: "fx/plasma_hit" }, projectile: proj("plasma_bolt", 900) }),
  // Ghillie: every 5th shot is a headshot for 3x damage.
  gun({ id: "ghillie_sniper_rifle", name: "Ghillie Sniper Rifle", rarity: "legendary", signature: true, grip: [29, 23], muzzle: [119, 13], damage: 9, perSec: 1.4, energy: 1, spread: 0, crit: 0.1, sound: "gun_sniper",
    onHit: [{ kind: "nthShotCrit", every: 5, mult: 3, label: "HEADSHOT", sound: "sniper_headshot_ding" }], projectile: proj("sniper_tracer", 1500, { pierce: 1, knockback: 240 }) }),
  // Sea Monster: a short water stream (the summon is his passive).
  gun({ id: "sea_water_gun", name: "Sea Water Gun", rarity: "legendary", signature: true, grip: [20, 60], muzzle: [102, 32], damage: 2, perSec: 10, energy: 1, energyEvery: 5, spread: 0, crit: 0, sound: "gun_water",
    fx: { beam: "beam/water_stream", beamEnd: "fx/water_splash" }, projectile: proj("water_droplet", 0, { beam: true, knockback: 60, range: 320 }) }),
  // Rasta Ninja: thrown stars; every 10th one circles its target and hits it 5 more times.
  gun({ id: "ninja_stars", name: "Ninja Stars", rarity: "legendary", signature: true, grip: [23, 23], muzzle: [23, 23], damage: 5, perSec: 4, energy: 0, spread: 3, crit: 0.1, sound: "ninja_star_whoosh",
    onHit: [{ kind: "orbitHits", every: 10, hits: 5, intervalMs: 150, radiusPx: 40 }], fx: { hit: "fx/ninja_star_hit", muzzle: null }, projectile: proj("ninja_star", 780, { knockback: 80, anim: "proj/ninja_star" }) }),
  // Kryptic: a black electric beam (the demon is his passive).
  gun({ id: "black_lightning_gun", name: "Black Lightning Gun", rarity: "legendary", signature: true, grip: [18, 65], muzzle: [95, 43], damage: 3, perSec: 10, energy: 1, energyEvery: 5, spread: 0, crit: 0.03, sound: "gun_laser",
    fx: { beam: "beam/black_lightning", beamEnd: "fx/black_lightning_hit" }, projectile: proj("laser_segment", 0, { beam: true, knockback: 0, range: 560 }) }),
  // Professor Provolone: a cheese stream that keeps hurting; every 30 s it greases its target (can't shoot, slides).
  gun({ id: "cheese_cannon", name: "Cheese Cannon", rarity: "legendary", signature: true, grip: [21, 71], muzzle: [114, 36], damage: 2, perSec: 8, energy: 1, energyEvery: 5, spread: 0, crit: 0, sound: "gun_cheese",
    onHit: [{ kind: "status", status: "cheesed" }, { kind: "status", status: "greased", cooldownMs: 30000, sound: "cheese_grease_squelch" }],
    fx: { beam: "beam/cheese_stream", beamEnd: "fx/cheese_splat" }, projectile: proj("cheese_glob", 0, { beam: true, knockback: 40, range: 300 }) }),
  // ---- Melee ----
  melee({ id: "baseball_bat", name: "Slugger Bat", rarity: "common", grip: [16, 14], tip: [112, 12], damage: 6, perSec: 2.5, reach: 110, knockback: 520 }),
  melee({ id: "machete", name: "Jungle Machete", rarity: "common", grip: [12, 13], tip: [94, 9], damage: 7, perSec: 3, reach: 92 }),
  melee({ id: "katana", name: "Purple Katana", rarity: "rare", grip: [13, 14], tip: [122, 10], damage: 9, perSec: 3, reach: 120, crit: 0.15 }),
  melee({ id: "frying_pan", name: "Frying Pan", rarity: "uncommon", grip: [12, 16], tip: [88, 16], damage: 8, perSec: 2, reach: 86, stunMs: 500, deflects: true, knockback: 320 }),
  melee({ id: "crowbar", name: "Crowbar", rarity: "uncommon", grip: [32, 11], tip: [100, 13], damage: 7, perSec: 2.5, reach: 98 }),
  melee({ id: "neon_blade", name: "Neon Blade", rarity: "legendary", grip: [12, 13], tip: [118, 11], damage: 12, perSec: 3, reach: 116, crit: 0.15, deflects: true }),
];

/** The numbers shown on the floor-weapon pop-up. */
export function weaponStatLines(w: WeaponDef): { label: string; value: string }[] {
  const shots = w.projectile && w.projectile.count > 1 ? ` x${w.projectile.count}` : "";
  return [
    { label: "Damage", value: `${w.damage}${shots}` },
    { label: "Energy", value: (w.energyEvery ?? 1) > 1 ? `${w.energyCost} per ${w.energyEvery} shots` : String(w.energyCost) },
    { label: "Crit", value: `${Math.round(w.critChance * 100)}%` },
    { label: "Spread", value: w.kind === "melee" ? `${w.melee?.arcDeg ?? 0}° swing` : `${w.spreadDeg}°` },
  ];
}

export function getWeapon(id: string): WeaponDef | undefined {
  return WEAPONS.find((w) => w.id === id);
}
