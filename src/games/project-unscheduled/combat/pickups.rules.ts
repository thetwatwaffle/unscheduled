/** What each pickup does to the run, and which bonus pickups drop where. No Phaser here. */
import { ENERGY_CRYSTAL } from "../config";
import type { PowderId, RunState } from "../run";
import type { Rng } from "./rules";

export type BonusKind = "ammo_crate" | "armor_shard" | "mystery_capsule" | "vendor_keycard";
export type PickupKind = "coin" | "energy" | "heart" | PowderId | BonusKind;

/** What the bonus pickups give. */
export const BONUS = {
  /** Ammo crate: a big energy refill. */
  ammoCrateEnergy: 80,
  /** Armor shard: armor back, up to the maximum. */
  armorShard: 2,
  /** Mystery capsule: one of these at random. */
  capsule: [{ coins: 6 }, { energy: 40 }, { armor: 2 }, { heal: 1 }] as { coins?: number; energy?: number; armor?: number; heal?: number }[],
} as const;

/** Chance of each bonus pickup from a dead enemy, a broken crate or barrel, and an opened chest. */
export const BONUS_DROPS: Record<"enemy" | "prop" | "chest", { kind: BonusKind; chance: number }[]> = {
  enemy: [{ kind: "armor_shard", chance: 0.05 }, { kind: "mystery_capsule", chance: 0.04 }, { kind: "vendor_keycard", chance: 0.03 }],
  prop: [{ kind: "mystery_capsule", chance: 0.08 }, { kind: "ammo_crate", chance: 0.06 }],
  chest: [{ kind: "ammo_crate", chance: 0.5 }, { kind: "armor_shard", chance: 0.5 }, { kind: "vendor_keycard", chance: 0.35 }],
};

/** The bonus pickups one source drops this time. */
export function rollBonus(source: keyof typeof BONUS_DROPS, rng: Rng): BonusKind[] {
  return BONUS_DROPS[source].filter((d) => rng() < d.chance).map((d) => d.kind);
}

/** Applies a pickup to the run. Returns false when it should stay on the floor (a heart at full health). */
export function applyPickup(kind: PickupKind, run: RunState, rng: Rng): boolean {
  switch (kind) {
    case "coin":
      run.addCoins(1);
      return true;
    case "energy": {
      if (run.energy >= run.stats.maxEnergy) return false;
      const [min, max] = ENERGY_CRYSTAL;
      run.addEnergy(min + Math.floor(rng() * (max - min + 1)));
      return true;
    }
    case "heart":
      if (run.hp >= run.stats.maxHp) return false;
      run.heal(1);
      return true;
    case "ammo_crate":
      if (run.energy >= run.stats.maxEnergy) return false;
      run.addEnergy(BONUS.ammoCrateEnergy);
      return true;
    case "armor_shard":
      if (run.armor >= run.stats.maxArmor) return false;
      run.addArmor(BONUS.armorShard);
      return true;
    case "vendor_keycard":
      run.keycards += 1;
      return true;
    case "mystery_capsule": {
      const prize = BONUS.capsule[Math.floor(rng() * BONUS.capsule.length)] ?? BONUS.capsule[0];
      if (prize?.coins) run.addCoins(prize.coins);
      if (prize?.energy) run.addEnergy(prize.energy);
      if (prize?.armor) run.addArmor(prize.armor);
      if (prize?.heal) run.heal(prize.heal);
      return true;
    }
    default:
      run.powder[kind] += 1;
      return true;
  }
}
