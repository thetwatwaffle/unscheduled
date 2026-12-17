/** Puddles on the floor: drawn under everyone, and whoever stands in one gets its status. */
import * as Phaser from "phaser";
import { itemAnim, ITEMS_ATLAS } from "../assetManifest";
import type { Clock } from "../clock";
import { getHazard, inPuddle, MAX_PUDDLES, type HazardDef } from "../hazards";
import type { DamageSystem } from "./damage";
import { getStatus, type StatusDef } from "./status";

/** Who a puddle hurts: the player's own puddles hurt enemies, an enemy's hurt the player. */
export type PuddleSide = "enemies" | "player";
interface Puddle { def: HazardDef; x: number; y: number; until: number; side: PuddleSide; sprite: Phaser.GameObjects.Sprite }

export class HazardSystem {
  private puddles: Puddle[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly damage: DamageSystem, private readonly clock: Clock) {}

  get count(): number {
    return this.puddles.length;
  }

  spawn(id: string, x: number, y: number, side: PuddleSide): void {
    const def = getHazard(id);
    if (!def) return;
    // One puddle of a kind per spot: a second one just keeps the first going.
    const same = this.puddles.find((p) => p.def === def && p.side === side && Math.hypot(p.x - x, p.y - y) < def.radiusPx * 0.8);
    if (same) {
      same.until = this.clock.now + def.durationMs;
      return;
    }
    if (this.puddles.length >= MAX_PUDDLES) this.remove(this.puddles[0]);
    const sprite = this.scene.add.sprite(x, y, ITEMS_ATLAS).setOrigin(0.5).setDepth(-4).setAlpha(0);
    sprite.play({ key: itemAnim(def.art), repeat: -1 });
    sprite.setDisplaySize(def.radiusPx * 2.3, def.radiusPx * 2.3 * 0.75);
    if (side === "player") sprite.setTint(0xffb4b4);
    this.scene.tweens.add({ targets: sprite, alpha: 0.95, duration: 180 });
    this.puddles.push({ def, x, y, until: this.clock.now + def.durationMs, side, sprite });
  }

  /** Call every frame. player = the player's feet; onPlayer = put this status on the player. */
  update(player: { x: number; y: number }, onPlayer: (status: StatusDef) => void): void {
    const now = this.clock.now;
    const targets = this.damage.targets();
    for (const p of [...this.puddles]) {
      if (now >= p.until) {
        this.remove(p);
        continue;
      }
      // The last half second it fades, as a warning that it is about to go.
      if (p.until - now < 500) p.sprite.setAlpha(Math.max(0, (p.until - now) / 500));
      const status = getStatus(p.def.status);
      if (!status) continue;
      if (p.side === "player") {
        if (inPuddle(p.def, p.x, p.y, player.x, player.y)) onPlayer(status);
      } else {
        for (const t of targets) if (inPuddle(p.def, p.x, p.y, t.x, t.y)) this.damage.applyStatus(t, status);
      }
    }
  }

  private remove(p: Puddle | undefined): void {
    if (!p) return;
    this.puddles = this.puddles.filter((x) => x !== p);
    p.sprite.destroy();
  }
}
