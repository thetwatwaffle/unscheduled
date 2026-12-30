/**
 * Heroes, weapons and enemies. Every number here is a STARTING VALUE: change it freely, nothing else needs editing.
 * damage = enemy health taken per hit, cost = energy per attack, rate = ms between attacks,
 * reach / radius / range = level pixels (16 per tile), speed = level pixels per second.
 */
import { GRIPS } from "./frames";
import type { FoeKind, Hero, HeroId, HeroStats, StatusId, Weapon, WeaponId } from "./types";

/** The same for everyone until the owner decides otherwise. */
const BASE: HeroStats = { maxHp: 6, maxArmor: 5, maxEnergy: 200, speed: 150 };
const hero = (id: HeroId, name: string, weapon: WeaponId | null): Hero => ({
  id,
  name,
  weapon,
  stats: { ...BASE },
});

export const HEROES: readonly Hero[] = [
  hero("waffler", "The Waffler", "waffle_laser"),
  hero("milk", "Milk Wizard", "milk_staff"),
  hero("syrup", "Syrup", "syrup_blaster"),
  hero("cinnamon", "Cinnamon Ranger", "cinnamon_bow"),
  hero("cheese", "Cheese Wizard", "cheese_railgun"),
  hero("bambi", "Bambi Bacon", "bacon_blaster"),
  hero("coffee", "Coffee", "espresso_blaster"),
  hero("egg", "Egg Ninja", "egg_katana"),
  // No weapon of their own yet: the player picks one on the hero screen.
  hero("caroline", "Cookie Caroline", null),
  hero("orange", "Officer Orange", null),
  hero("pancake", "Paramedic Pancake", null),
  hero("toast", "Firefighter French Toast", null),
  hero("hashbrown", "Hobo Hashbrown", null),
];

const held = (id: WeaponId) => {
  const g = GRIPS[id];
  return {
    id,
    grip: { x: g.grip[0], y: g.grip[1] },
    muzzle: { x: g.muzzle[0], y: g.muzzle[1] },
    onHit: [],
    size: 1,
    out: 0,
  };
};

export const WEAPONS: readonly Weapon[] = [
  {
    ...held("waffle_laser"),
    kind: "laser",
    name: "Waffle Laser Rifle",
    says: "Locks on, then bounces to one more enemy for half damage.",
    damage: 5,
    cost: 1,
    rate: 330,
    reach: 176,
    autoTarget: true,
    frames: { fire: [4, 3, 1], fireMs: [90, 150, 220] },
    knockback: 60,
    glow: 0xff7a1f,
    onHit: [{ kind: "chain", targets: 1, damageMult: 0.5, range: 90, art: "beam/chain" }],
  },
  {
    ...held("milk_staff"),
    kind: "slam",
    name: "Milk Staff",
    says: "One heavy slam that splashes milk over everyone close by.",
    damage: 15,
    cost: 2,
    rate: 820,
    slam: { radius: 40, ahead: 24, ms: 620, hitAt: 310 },
    knockback: 240,
    glow: 0xffffff,
    size: 1.05,
  },
  {
    ...held("syrup_blaster"),
    kind: "gun",
    name: "Syrup Blaster",
    says: "Coats enemies in syrup: very slow, and it keeps hurting.",
    damage: 4,
    cost: 1,
    rate: 360,
    spread: 4,
    shot: { art: "proj/syrup", speed: 200, scale: 0.27, pierce: 0, life: 1.3 },
    frames: { fire: [2, 3, 4], fireMs: [50, 110, 210] },
    knockback: 50,
    glow: 0xffa32b,
    hitFx: "fx/syrup_splat",
    size: 1.05,
    out: 3,
    onHit: [{ kind: "status", status: "syruped", durationMs: 3000 }],
  },
  {
    ...held("cinnamon_bow"),
    kind: "gun",
    name: "Cinnamon Bow",
    says: "Draws back, then looses an arrow whose tip lights up in flight.",
    damage: 11,
    cost: 2,
    rate: 700,
    chargeMs: 300,
    spread: 0,
    shot: { art: "proj/arrow", speed: 330, scale: 0.24, pierce: 1, life: 1.1 },
    frames: { charge: [1, 2, 3], fire: [4, 5], fireMs: [90, 200] },
    knockback: 140,
    glow: 0xffa53a,
    size: 1.15,
    out: 7,
  },
  {
    ...held("cheese_railgun"),
    kind: "rail",
    name: "Cheese Railgun",
    says: "Charges up, then fires straight through everything in line.",
    damage: 18,
    cost: 5,
    rate: 1300,
    chargeMs: 480,
    reach: 260,
    frames: { charge: [1, 2], fire: [3, 2, 1], fireMs: [140, 260, 420] },
    smoke: true,
    knockback: 200,
    glow: 0xffd23d,
    size: 1.1,
  },
  {
    ...held("bacon_blaster"),
    kind: "gun",
    name: "Bacon Blaster",
    says: "Quick, sizzling bacon shots.",
    damage: 4,
    cost: 1,
    rate: 230,
    spread: 6,
    shot: { art: "proj/bacon", speed: 280, scale: 0.27, pierce: 0, life: 1.2 },
    frames: { fire: [3, 2, 1], fireMs: [80, 130, 180] },
    knockback: 90,
    glow: 0xff5a36,
  },
  {
    ...held("espresso_blaster"),
    kind: "gun",
    name: "Espresso Blaster",
    says: "A scalding shot that bursts into steam.",
    damage: 7,
    cost: 1,
    rate: 400,
    spread: 2,
    shot: { art: "proj/espresso", speed: 310, scale: 0.34, pierce: 0, life: 1.2 },
    frames: { fire: [3, 4], fireMs: [90, 300] },
    knockback: 110,
    glow: 0xff8a3a,
    steam: true,
  },
  {
    ...held("egg_katana"),
    kind: "melee",
    name: "Egg Katana",
    says: "A wide yolk slash. Uses no energy and cuts bullets.",
    damage: 9,
    cost: 0,
    rate: 360,
    melee: { reach: 34, arcDeg: 130 },
    knockback: 130,
    glow: 0xffd23d,
    size: 1.1,
  },
];

export interface StatusRule {
  /** Walking speed while it lasts. */
  speedMult: number;
  /** Damage each tick, and how often. 0 = none. */
  dotDamage: number;
  dotEveryMs: number;
  /** Cannot act at all. */
  stops: boolean;
  tint: number;
  /** Damage number and particle colour. */
  color: number;
  overlay?: string;
}
const status = (rule: Partial<StatusRule> & Pick<StatusRule, "tint" | "color">): StatusRule => ({
  speedMult: 1,
  dotDamage: 0,
  dotEveryMs: 1000,
  stops: false,
  ...rule,
});
export const STATUSES: Readonly<Record<StatusId, StatusRule>> = {
  // From the Syrup Blaster.
  syruped: status({
    speedMult: 0.35,
    dotDamage: 1,
    dotEveryMs: 600,
    tint: 0xffc46b,
    color: 0xffb02e,
    overlay: "overlay/sticky",
  }),
  // From the cereal box toys.
  sticky: status({ speedMult: 0.5, tint: 0xffc46b, color: 0xffb02e, overlay: "overlay/sticky" }),
  burning: status({ dotDamage: 2, dotEveryMs: 500, tint: 0xff9a5a, color: 0xff7a2b }),
  frozen: status({ stops: true, speedMult: 0, tint: 0x7fd4ff, color: 0xbfeaff }),
  poisoned: status({ dotDamage: 1, dotEveryMs: 700, tint: 0x9aea7a, color: 0x6bd65a }),
  buttered: status({ stops: true, speedMult: 0, tint: 0xfff0a3, color: 0xffd95a }),
  blinded: status({ tint: 0xf3f7ff, color: 0xffffff }),
};

export interface FoeRule {
  hp: number;
  speed: number;
  r: number;
  scale: number;
  walk: number;
  fly: boolean;
}
export const FOES: Readonly<Record<FoeKind, FoeRule>> = {
  grunt: { hp: 14, speed: 40, r: 5, scale: 0.25, walk: 8, fly: false },
  shotgun: { hp: 22, speed: 46, r: 6, scale: 0.25, walk: 8, fly: false },
  drone: { hp: 10, speed: 36, r: 6, scale: 0.27, walk: 12, fly: true },
};

export const DEFAULT_HERO: HeroId = "waffler";
export const DEFAULT_WEAPON: WeaponId = "waffle_laser";

export function heroById(id: HeroId): Hero {
  const found = HEROES.find((h) => h.id === id);
  if (!found) throw new Error(`Unknown hero ${id}`);
  return found;
}
export function weaponById(id: WeaponId): Weapon {
  const found = WEAPONS.find((w) => w.id === id);
  if (!found) throw new Error(`Unknown weapon ${id}`);
  return found;
}
