/** Melee swings: an arc in front of the player that hits everything in reach once. */
import * as Phaser from "phaser";
import type { PropSystem } from "../dungeon/props";
import { RARITY_COLOR, type WeaponDef } from "../weapons";
import { weaponNeon } from "../weaponsAtlas";
import type { DamageSystem } from "./damage";
import type { EnemyShots } from "./enemyShots";
import type { NeonFx } from "./neonFx";
import { inArc } from "./rules";
import { sfx } from "./sound";

export class MeleeSystem {
  constructor(
    private readonly scene: Phaser.Scene,
    private readonly props: PropSystem,
    private readonly damage: DamageSystem,
    private readonly enemyShots: EnemyShots,
    private readonly neon: NeonFx | null = null,
  ) {}

  /** One swing from the hand at (x, y) toward aim. */
  swing(x: number, y: number, aim: number, weapon: WeaponDef, swing = 0): void {
    const m = weapon.melee;
    if (!m) return;
    const origin = { x, y };
    const neon = weapon.id === "sunnyside_shinobi" ? (swing % 2 === 0 ? 0x5ce1ff : 0xffe066) : weaponNeon(weapon.id);
    if (this.neon) this.neon.slash(x, y, aim, Math.max(m.reachPx, 92), neon);
    else this.slash(x, y, aim, m.reachPx, m.arcDeg, Phaser.Display.Color.HexStringToColor(RARITY_COLOR[weapon.rarity]).color);

    sfx(this.scene, "swing", weapon.sound);
    // A heavy weapon's mark on the ground where the swing lands.
    if (weapon.fx?.impact) this.damage.fx(weapon.fx.impact, x + Math.cos(aim) * m.reachPx * 0.75, y + Math.sin(aim) * m.reachPx * 0.75 + 30, 0, 0.9);
    for (const t of this.damage.targets()) {
      const c = t.hitCircle();
      if (inArc(origin, aim, c, m.reachPx, m.arcDeg, c.r)) this.damage.hit(t, weapon, c.x - x, c.y - y, m.knockback, m.stunMs, "melee");
    }
    for (const p of this.props.breakablesNear(x, y, m.reachPx + 24)) {
      if (inArc(origin, aim, { x: p.rect.centerX, y: p.rect.centerY }, m.reachPx, m.arcDeg, 24)) this.props.damage(p, 1);
    }
    // Every melee swing swats enemy bullets out of the air.
    this.enemyShots.clearArc(origin, aim, m.reachPx, m.arcDeg);
  }

  /** The quick curved streak that shows where the swing reached. */
  private slash(x: number, y: number, aim: number, reach: number, arcDeg: number, color: number): void {
    const half = (arcDeg * Math.PI) / 360;
    const g = this.scene.add.graphics({ x, y }).setDepth(1e6).setRotation(aim);
    g.lineStyle(10, color, 0.35).beginPath().arc(0, 0, reach * 0.82, -half, half).strokePath();
    g.lineStyle(4, 0xffffff, 0.9).beginPath().arc(0, 0, reach * 0.9, -half, half).strokePath();
    this.scene.tweens.add({ targets: g, alpha: 0, scale: 1.12, duration: 150, onComplete: () => g.destroy() });
  }
}
