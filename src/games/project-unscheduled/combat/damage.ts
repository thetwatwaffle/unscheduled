/** Dealing damage: what can be hit, floating numbers, impact effects and explosions. */
import * as Phaser from "phaser";
import { itemAnim, ITEMS_ATLAS } from "../assetManifest";
import { ITEM_SCALE, PROP_HP } from "../config";
import { shake } from "../fx";
import type { PropSystem } from "../dungeon/props";
import { FONT } from "../scenes/ui";
import { baseMods, type RunMods } from "../run";
import type { WeaponDef } from "../weapons";
import { rollDamage, type Rng } from "./rules";
import { sfx } from "./sound";

/** bullet = a projectile or beam (a shield can block it); melee and blast go around shields. */
export type HitKind = "bullet" | "melee" | "blast";

export interface Hit {
  kind: HitKind;
  /** Unit direction the hit travels in. */
  dx: number;
  dy: number;
  amount: number;
  crit: boolean;
  /** Push, in px/s. */
  kx: number;
  ky: number;
  stunMs: number;
}

/** Anything the player's weapons can hurt. Enemies implement this. */
export interface Hittable {
  x: number;
  y: number;
  active: boolean;
  /** Where the body is on screen, for bullets, beams and swings. */
  hitCircle(): { x: number; y: number; r: number };
  /** Returns false when the hit did nothing (blocked by a shield, or the target cannot be hurt yet). */
  takeHit(hit: Hit): boolean;
}

const isHittable = (o: unknown): o is Hittable => typeof (o as Hittable).takeHit === "function" && typeof (o as Hittable).hitCircle === "function";

export class DamageSystem {
  private readonly fxPool: Phaser.GameObjects.Group;
  /** Called for every explosion that is not the player's own, so the scene can hurt the player. */
  onExplosion: (x: number, y: number, radius: number, damage: number) => void = () => undefined;
  /** Called on every critical hit (the scene freezes for a moment). */
  onCrit: () => void = () => undefined;
  /** Targets that are not in the enemy group. */
  readonly extra: Hittable[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly enemies: Phaser.Physics.Arcade.Group,
    private readonly props: PropSystem,
    readonly rng: Rng = Math.random,
    /** The run's buffs (crit chance, melee damage). */
    private readonly mods: () => RunMods = baseMods,
  ) {
    this.fxPool = scene.add.group({ classType: Phaser.GameObjects.Sprite, maxSize: 80 });
  }

  /** Living things the player can hit: every enemy, plus anything in `extra` (the boss). */
  targets(): Hittable[] {
    return [...(this.enemies.getChildren() as unknown[]), ...this.extra].filter((e): e is Hittable => isHittable(e) && e.active);
  }

  /** One weapon hit on one target: rolls the crit, pushes it away along (dirX, dirY) and shows the number. */
  hit(target: Hittable, weapon: WeaponDef, dirX: number, dirY: number, knockback: number, stunMs = 0, kind: HitKind = "bullet"): void {
    const mods = this.mods();
    const { amount, crit } = rollDamage(Math.round(weapon.damage * (kind === "melee" ? mods.meleeMult : 1)), weapon.critChance + mods.critBonus, this.rng);
    const len = Math.hypot(dirX, dirY) || 1;
    const dx = dirX / len, dy = dirY / len;
    const c = target.hitCircle();
    if (!target.takeHit({ kind, dx, dy, amount, crit, kx: dx * knockback, ky: dy * knockback, stunMs })) return;
    this.number(c.x, c.y - c.r, amount, crit);
    sfx(this.scene, "hit");
    if (crit) this.onCrit();
  }

  /** Floating damage number: white, or bigger and yellow for a crit. */
  number(x: number, y: number, amount: number, crit: boolean): void {
    this.floatText(x + (this.rng() - 0.5) * 24, y, String(amount), crit ? "#fde047" : "#ffffff", crit ? 26 : 20);
  }

  floatText(x: number, y: number, text: string, color: string, size = 18): void {
    const t = this.scene.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "bold", color, stroke: "#000000", strokeThickness: 4 }).setOrigin(0.5).setDepth(2e6);
    this.scene.tweens.add({ targets: t, y: y - 36, alpha: 0, duration: 550, ease: "Quad.easeOut", onComplete: () => t.destroy() });
  }

  /** Plays a one-shot effect from the items atlas (muzzle flash, hit spark...). */
  fx(anim: string, x: number, y: number, rotation = 0, scale = ITEM_SCALE): void {
    const s = this.fxPool.get(x, y, ITEMS_ATLAS) as Phaser.GameObjects.Sprite | null;
    if (!s) return;
    s.setActive(true).setVisible(true).setPosition(x, y).setRotation(rotation).setScale(scale).setDepth(1e6).setAlpha(1);
    s.play(itemAnim(anim));
    s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.fxPool.killAndHide(s));
  }

  /** Area damage: every target and breakable prop in the radius, pushed away from the centre. */
  explode(x: number, y: number, radius: number, weapon: WeaponDef, knockback: number): void {
    // The explosion art is 192px across; size it to the blast.
    this.fx("fx/explosion", x, y, 0, (radius * 2.4) / 192);
    shake(this.scene, 120, 0.006);
    sfx(this.scene, "explosion");
    for (const t of this.targets()) {
      const c = t.hitCircle();
      if (Phaser.Math.Distance.Between(x, y, c.x, c.y) <= radius + c.r) this.hit(t, weapon, c.x - x, c.y - y, knockback, 0, "blast");
    }
    for (const p of this.props.breakablesNear(x, y, radius + 24)) this.props.damage(p, PROP_HP);
  }

  /** An explosion that is nobody's weapon (an exploding enemy): hurts enemies, breakable props and the player. */
  boom(x: number, y: number, radius: number, damage: number): void {
    this.fx("fx/explosion", x, y, 0, (radius * 2.4) / 192);
    shake(this.scene, 120, 0.006);
    sfx(this.scene, "explosion");
    this.blast(x, y, radius, damage);
    for (const p of this.props.breakablesNear(x, y, radius + 24)) this.props.damage(p, PROP_HP);
    this.onExplosion(x, y, radius, damage);
  }

  /** Flat area damage to enemies with no weapon behind it (barrels, exploding enemies): no crit. */
  blast(x: number, y: number, radius: number, damage: number, knockback = 300): void {
    for (const t of this.targets()) {
      const c = t.hitCircle();
      if (Phaser.Math.Distance.Between(x, y, c.x, c.y) > radius + c.r) continue;
      const len = Math.hypot(c.x - x, c.y - y) || 1;
      const dx = (c.x - x) / len, dy = (c.y - y) / len;
      if (t.takeHit({ kind: "blast", dx, dy, amount: damage, crit: false, kx: dx * knockback, ky: dy * knockback, stunMs: 0 })) this.number(c.x, c.y - c.r, damage, false);
    }
  }
}
