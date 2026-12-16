/** What drops: an enemy's loot roll and picking a weapon from the registry. No Phaser. */
import { CHEST } from "../config";
import type { EnemyDrops } from "../enemies";
import { WEAPONS, type ChestTier, type WeaponRarity } from "../weapons";
import type { Rng } from "./rules";

export const RARITY_ORDER: readonly WeaponRarity[] = ["common", "uncommon", "rare", "epic", "legendary"];

const between = (range: [number, number], rng: Rng): number => range[0] + Math.floor(rng() * (range[1] - range[0] + 1));

/**
 * A weapon id picked by weight from the registry's dropSources.
 * chest = only weapons that chest tier can hold; rarityMax = nothing rarer than this.
 */
export function rollWeapon(rng: Rng, opts: { level: number; chest?: ChestTier; rarityMax?: WeaponRarity; vendor?: boolean; exclude?: readonly string[] }): string | null {
  const max = opts.rarityMax ? RARITY_ORDER.indexOf(opts.rarityMax) : RARITY_ORDER.length - 1;
  const pool = WEAPONS.filter((w) => {
    const chest = opts.chest;
    return w.dropSources.weight > 0 && w.dropSources.minLevel <= opts.level && RARITY_ORDER.indexOf(w.rarity) <= max
      && (!chest || w.dropSources.chests.includes(chest)) && (!opts.vendor || w.dropSources.vendor) && !opts.exclude?.includes(w.id);
  });
  // The vendor's shelf leans toward rarer weapons on later levels.
  const weight = (w: (typeof WEAPONS)[number]) => w.dropSources.weight * (opts.vendor ? vendorRarityBias(w.rarity, opts.level) : 1);
  const total = pool.reduce((sum, w) => sum + weight(w), 0);
  if (total <= 0) return null;
  let roll = rng() * total;
  return (pool.find((w) => (roll -= weight(w)) < 0) ?? pool[pool.length - 1])?.id ?? null;
}

/** How much more often the vendor stocks a rarity on a level: level 1 keeps the registry weights. */
export function vendorRarityBias(rarity: WeaponRarity, level: number): number {
  return 1 + RARITY_ORDER.indexOf(rarity) * 0.35 * Math.max(0, level - 1);
}

export interface ChestLoot { weaponId: string | null; coins: number; energy: number; heart: boolean }

/** What a chest pops out: one weapon its tier can hold, some coins and energy, and a heart from the best chests. */
export function chestLoot(tier: ChestTier, level: number, rng: Rng): ChestLoot {
  return {
    weaponId: rollWeapon(rng, { level, chest: tier }),
    coins: between([...CHEST.coins[tier]] as [number, number], rng),
    energy: between([...CHEST.energy[tier]] as [number, number], rng),
    heart: CHEST.heart[tier],
  };
}

export interface DropRoll { coins: number; energy: number; heart: boolean; weaponId: string | null }

/** One enemy's loot: coins, energy crystals, a rare heart and a rare weapon. */
export function rollDrops(drops: EnemyDrops, level: number, rng: Rng): DropRoll {
  const coins = between(drops.coins, rng);
  const energy = between(drops.energy, rng);
  const heart = rng() < drops.healthChance;
  const weaponId = rng() < drops.weaponChance ? rollWeapon(rng, { level, rarityMax: drops.weaponRarityMax }) : null;
  return { coins, energy, heart, weaponId };
}

export { between };
