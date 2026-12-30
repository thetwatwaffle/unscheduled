/** Shared shapes for Breakfast Club. No React, no Phaser, no DOM. */
import type { ToyId } from "./toys";

export type HeroId =
  | "waffler"
  | "milk"
  | "syrup"
  | "cinnamon"
  | "cheese"
  | "bambi"
  | "coffee"
  | "egg"
  | "caroline"
  | "orange"
  | "pancake"
  | "toast"
  | "hashbrown";
export type WeaponId =
  | "waffle_laser"
  | "milk_staff"
  | "syrup_blaster"
  | "cinnamon_bow"
  | "cheese_railgun"
  | "bacon_blaster"
  | "espresso_blaster"
  | "egg_katana";
export type FoeKind = "grunt" | "shotgun" | "drone";
export type StatusId =
  "syruped" | "sticky" | "burning" | "frozen" | "poisoned" | "buttered" | "blinded";
export type Point = { x: number; y: number };
export type Pair = readonly [number, number];
/** x, y, width, height inside an art file. */
export type Box = readonly [number, number, number, number];

export interface HeroStats {
  maxHp: number;
  maxArmor: number;
  maxEnergy: number;
  /** 150 is normal walking speed. */
  speed: number;
}
export interface Hero {
  id: HeroId;
  name: string;
  /** null = no weapon of their own yet, so the player picks one on the hero screen. */
  weapon: WeaponId | null;
  stats: HeroStats;
}

export type OnHit =
  | { kind: "chain"; targets: number; damageMult: number; range: number; art: string }
  | { kind: "status"; status: StatusId; durationMs: number };

interface WeaponBase {
  id: WeaponId;
  name: string;
  says: string;
  damage: number;
  /** Energy per attack. */
  cost: number;
  /** Milliseconds between attacks. */
  rate: number;
  knockback: number;
  glow: number;
  /** Drawn size, 1 = normal. */
  size: number;
  /** How far from the body it is held, in level pixels. */
  out: number;
  onHit: readonly OnHit[];
  /** Which pictures to show while winding up and just after firing. */
  frames?: { charge?: readonly number[]; fire: readonly number[]; fireMs: readonly number[] };
  chargeMs?: number;
  autoTarget?: boolean;
  steam?: boolean;
  smoke?: boolean;
  hitFx?: string;
  grip: Point;
  muzzle: Point;
}
export interface LaserWeapon extends WeaponBase {
  kind: "laser";
  reach: number;
}
export interface RailWeapon extends WeaponBase {
  kind: "rail";
  reach: number;
}
export interface GunWeapon extends WeaponBase {
  kind: "gun";
  spread: number;
  shot: { art: string; speed: number; scale: number; pierce: number; life: number };
}
export interface SlamWeapon extends WeaponBase {
  kind: "slam";
  slam: { radius: number; ahead: number; ms: number; hitAt: number };
}
export interface MeleeWeapon extends WeaponBase {
  kind: "melee";
  melee: { reach: number; arcDeg: number };
}
export type Weapon = LaserWeapon | RailWeapon | GunWeapon | SlamWeapon | MeleeWeapon;

/** One of the hero's own arms: "r" is their right arm, which is on the left of the screen when they face you. */
export type Arm = "r" | "l";
export type LegArt = "Sl" | "Sr" | "Nl" | "Nr" | "El";
export interface Rig {
  /** Part name -> x, y, width, height in the file, then its offset in the 168 x 144 drawing cell. */
  f: Readonly<Record<string, readonly [number, number, number, number, number, number]>>;
  /** Neck joint and hip height for each of the drawings round the circle (0 = facing you, then turning right). */
  neck: readonly Pair[];
  hip: readonly number[];
  /** Wings, staffs or bindles cross this hero's neck, so head and body turn as one piece. */
  joined: boolean;
  /** Hip joint of each leg drawing. */
  legs: Readonly<Record<LegArt, Pair>>;
  /** Shoulders seen from the front (S), the back (N) and the right side (E). */
  arms: Readonly<Partial<Record<Arm, Readonly<Record<"S" | "N" | "E", Pair>>>>>;
}
export interface FoeArt {
  w: number;
  h: number;
  oy: number;
  /** First frame and frames per direction. */
  anims: { run: Pair; attack: Pair; death: Pair };
}

/** What the on-screen display needs. Sent to the page only when something in it changes. */
export interface HudState {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  energy: number;
  maxEnergy: number;
  coins: number;
  rollReady: boolean;
  level: number;
  toys: readonly ToyId[];
  /** What the round action button does right now. */
  action: { kind: "swap" | "take"; weapon: WeaponId } | { kind: "open" } | null;
  rooms: readonly {
    cell: Pair;
    type: "start" | "fight" | "chest" | "exit";
    seen: boolean;
    here: boolean;
  }[];
  links: readonly { a: Pair; b: Pair }[];
}
export interface RunResult {
  /** True after clearing a level, false after running out of health. */
  won: boolean;
  /** The level just cleared or lost. */
  level: number;
  score: number;
  coins: number;
  defeated: number;
  /** Time actually played, pauses not counted. */
  timeMs: number;
  heroId: HeroId;
}
/** What the page gives the game. */
export interface GameHost {
  onHud(state: HudState): void;
  onTip(text: string): void;
  onBanner(text: string): void;
  onFinished(result: RunResult): void;
  /** The cereal box was opened. The page pauses the game and shows the toy. */
  onToy(toy: ToyId): void;
  /** Called when a level is on screen and ready to play. */
  onReady(): void;
}
