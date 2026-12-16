/**
 * Permanent upgrades a player may own. This is plumbing for future paid
 * upgrades: there is NO payment, checkout or purchase screen here.
 * Add an upgrade by appending to UPGRADES; applyUpgrades picks it up.
 */
import type { CharacterStats } from "./characters";

export interface UpgradeEffect {
  extraLives: number;
  maxHp: number;
  maxArmor: number;
  maxEnergy: number;
  /** Weapon id that replaces the character's starting weapon. */
  startingWeapon: string;
  /** Skin id (art swap, no gameplay effect). */
  skin: string;
  coinBonusPct: number;
}

export interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  /** Display only. Nothing in the game charges this. */
  pricePlaceholder: string;
  /** Applied once per owned level. */
  effect: Partial<UpgradeEffect>;
  stackable: boolean;
  maxLevel: number;
}

export const UPGRADES: UpgradeDef[] = [
  { id: "extra_life", name: "Extra Life", description: "Revive once per run with full health and armor.", pricePlaceholder: "$0.99", effect: { extraLives: 1 }, stackable: true, maxLevel: 3 },
  { id: "armor_plate", name: "Armor Plate", description: "+1 maximum armor.", pricePlaceholder: "$0.99", effect: { maxArmor: 1 }, stackable: true, maxLevel: 3 },
  { id: "energy_cell", name: "Energy Cell", description: "+40 maximum energy.", pricePlaceholder: "$0.99", effect: { maxEnergy: 40 }, stackable: true, maxLevel: 2 },
  { id: "starter_shotgun", name: "Starter Shotgun", description: "Begin every run with a shotgun.", pricePlaceholder: "$1.99", effect: { startingWeapon: "shotgun" }, stackable: false, maxLevel: 1 },
  { id: "skin_placeholder", name: "Skin (placeholder)", description: "A cosmetic look. No gameplay effect.", pricePlaceholder: "$1.99", effect: { skin: "placeholder" }, stackable: false, maxLevel: 1 },
];

/** Upgrade id -> owned level (0 or absent = not owned). */
export type OwnedUpgrades = Record<string, number>;

export interface BaseRunStats extends CharacterStats {
  startingWeapon: string;
}

/** The numbers a run actually starts with. */
export interface RunStats extends BaseRunStats {
  extraLives: number;
  skin: string | null;
  coinBonusPct: number;
}

/** Owned level, limited to what the upgrade allows. Unknown ids and bad values count as 0. */
export function ownedLevel(def: UpgradeDef, owned: OwnedUpgrades): number {
  const raw = owned[def.id];
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(Math.floor(raw), def.stackable ? def.maxLevel : 1);
}

/** Base character stats plus every owned upgrade. Pure: never mutates its inputs. */
export function applyUpgrades(base: BaseRunStats, owned: OwnedUpgrades): RunStats {
  const out: RunStats = { ...base, extraLives: 0, skin: null, coinBonusPct: 0 };
  for (const def of UPGRADES) {
    const level = ownedLevel(def, owned);
    if (level === 0) continue;
    const e = def.effect;
    out.extraLives += (e.extraLives ?? 0) * level;
    out.maxHp += (e.maxHp ?? 0) * level;
    out.maxArmor += (e.maxArmor ?? 0) * level;
    out.maxEnergy += (e.maxEnergy ?? 0) * level;
    out.coinBonusPct += (e.coinBonusPct ?? 0) * level;
    if (e.startingWeapon) out.startingWeapon = e.startingWeapon;
    if (e.skin) out.skin = e.skin;
  }
  return out;
}
