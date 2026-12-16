/** What each pickup does to the run. No Phaser here. */
import { ENERGY_CRYSTAL } from "../config";
import type { PowderId, RunState } from "../run";
import type { Rng } from "./rules";

export type PickupKind = "coin" | "energy" | "heart" | PowderId;

/** Applies a pickup to the run. Returns false when it should stay on the floor (a heart at full health). No Phaser needed. */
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
    default:
      run.powder[kind] += 1;
      return true;
  }
}
