/** The Dark Web Vendor's rules with no Phaser: what he lays out, what buying does, and when he visits. */
import { rollWeapon } from "../combat/loot";
import type { Rng } from "../combat/rules";
import { VENDOR } from "../config";
import type { RunState } from "../run";
import { getWeapon } from "../weapons";

/** The vendor's sheet: 128px frames, 6 columns, facing south. */
export const VENDOR_SPRITE = {
  key: "vendor.keeper",
  frame: 128,
  originY: 0.9766,
  anims: {
    idle_S: { start: 0, frames: 6, fps: 6, loop: true },
    trade_S: { start: 6, frames: 12, fps: 10, loop: false },
  },
} as const;
export const vendorAnim = (name: keyof typeof VENDOR_SPRITE.anims): string => `vendor:${name}`;

export type StockItem =
  | { kind: "weapon"; weaponId: string; price: number }
  | { kind: "health" | "energy"; price: number };

export const REFILL_TEXT = {
  health: { name: "Health refill", description: "Back to full health." },
  energy: { name: "Energy refill", description: "Back to full energy." },
} as const;

/** The items laid out on the mats: mostly weapons (never two the same), now and then a refill. */
export function rollStock(rng: Rng, level: number, count: number = VENDOR.items, held: readonly string[] = []): StockItem[] {
  const stock: StockItem[] = [];
  const taken: string[] = [...held];
  for (let i = 0; i < count; i++) {
    const weaponId = rng() < VENDOR.refillChance ? null : rollWeapon(rng, { level, vendor: true, exclude: taken });
    const weapon = weaponId ? getWeapon(weaponId) : undefined;
    if (weapon) {
      taken.push(weapon.id);
      stock.push({ kind: "weapon", weaponId: weapon.id, price: weapon.price });
    } else {
      const kind = rng() < 0.5 ? "health" : "energy";
      stock.push({ kind, price: VENDOR.refillPrice[kind] });
    }
  }
  return stock;
}

export type BuyResult = "bought" | "poor" | "full";

/**
 * Pays for an item. A refill is applied here; a weapon is handed over by the
 * caller. "poor" = not enough coins; "full" = a refill that would do nothing
 * (nothing is charged for either).
 */
export function buy(item: StockItem, run: RunState): BuyResult {
  if (item.kind === "health" && run.hp >= run.stats.maxHp) return "full";
  if (item.kind === "energy" && run.energy >= run.stats.maxEnergy) return "full";
  if (!run.spendCoins(item.price)) return "poor";
  if (item.kind === "health") run.heal(run.stats.maxHp);
  if (item.kind === "energy") run.addEnergy(run.stats.maxEnergy);
  return "bought";
}

export interface VisitPlan { intervalMs: [number, number]; max: number; chance: number; guaranteed: boolean; guaranteedDelayMs: number }

/** When the vendor visits a map: a timer that only runs while he is away, and only fires where it is safe. */
export class VendorSchedule {
  visits = 0;
  private timer: number;
  private sure: boolean;

  constructor(private readonly plan: VisitPlan, private readonly rng: Rng) {
    this.sure = plan.guaranteed;
    this.timer = this.sure ? plan.guaranteedDelayMs : this.nextInterval();
  }

  private nextInterval(): number {
    const [min, max] = this.plan.intervalMs;
    return min + this.rng() * (max - min);
  }

  /**
   * Call every frame. present = he is on the map now; safe = no room is locked.
   * Returns true on the frame he should appear.
   */
  tick(deltaMs: number, present: boolean, safe: boolean): boolean {
    if (present || this.visits >= this.plan.max) return false;
    this.timer -= deltaMs;
    // Due but the player is locked in a fight: he waits for the doors to open.
    if (this.timer > 0 || !safe) return false;
    const comes = this.sure || this.rng() < this.plan.chance;
    this.sure = false;
    this.timer = this.nextInterval();
    if (comes) this.visits += 1;
    return comes;
  }
}
