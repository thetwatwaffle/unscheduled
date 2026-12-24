/** Dealing damage: what can be hit, floating numbers, impact effects and explosions. */
import * as Phaser from "phaser";
import { FX_ORIGINS, itemAnim, ITEMS_ATLAS, itemTex } from "../assetManifest";
import type { Clock } from "../clock";
import { ITEM_SCALE, PROP_HP } from "../config";
import { shake } from "../fx";
import type { PropSystem } from "../dungeon/props";
import { FONT } from "../scenes/ui";
import { baseMods, type RunMods } from "../run";
import type { WeaponDef } from "../weapons";
import { rollDamage, type Rng } from "./rules";
import { getStatus, StatusSet, type StatusDef } from "./status";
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
  /** Its own status effects (enemies react to them); targets without one get a plain set that only takes damage over time. */
  statuses?: StatusSet;
}

/** Extras for one hit: a damage multiplier, a marker word over the number, and whether the weapon's on-hit hooks run. */
export interface HitOpts { mult?: number; label?: string | null; hooks?: boolean }

const isHittable = (o: unknown): o is Hittable => typeof (o as Hittable).takeHit === "function" && typeof (o as Hittable).hitCircle === "function";

export class DamageSystem {
  private readonly fxPool: Phaser.GameObjects.Group;
  /** Called for every explosion that is not the player's own, so the scene can hurt the player. */
  onExplosion: (x: number, y: number, radius: number, damage: number) => void = () => undefined;
  /** Every blast, so kitchen hazards can chain and grease can ignite. */
  onAreaBlast: (x: number, y: number, radius: number) => void = () => undefined;
  /** Called on every critical hit (the scene freezes for a moment). */
  onCrit: () => void = () => undefined;
  /** Targets that are not in the enemy group. */
  readonly extra: Hittable[] = [];
  /** Draws the spark where a hit lands (the scene swaps in the enemy effects atlas). */
  onImpact: (x: number, y: number) => void = (x, y) => this.fx("fx/hit_spark", x, y);
  /** Called when a hook or a status with a sound cue goes off (key of the abilities manifest). */
  onCue: (sound: string) => void = () => undefined;
  /** Status sets of targets that have none of their own (the boss, practice dummies). */
  private readonly plain = new Map<Hittable, StatusSet>();
  private readonly overlays = new Map<Hittable, Phaser.GameObjects.Sprite>();
  /** When each "at most once per cooldown" hook may fire again, by weapon and status. */
  private readonly hookReadyAt = new Map<string, number>();

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly enemies: Phaser.Physics.Arcade.Group,
    private readonly props: PropSystem,
    readonly rng: Rng = Math.random,
    /** The run's buffs (crit chance, melee damage). */
    private readonly mods: () => RunMods = baseMods,
    private readonly clock: Clock = { now: 0, after: () => undefined },
  ) {
    this.fxPool = scene.add.group({ classType: Phaser.GameObjects.Sprite, maxSize: 80 });
  }

  /** Living things the player can hit: every enemy, plus anything in `extra` (the boss). */
  targets(): Hittable[] {
    return [...(this.enemies.getChildren() as unknown[]), ...this.extra].filter((e): e is Hittable => isHittable(e) && e.active);
  }

  /** The status effects on a target. */
  statusOf(target: Hittable): StatusSet {
    if (target.statuses) return target.statuses;
    let set = this.plain.get(target);
    if (!set) {
      set = new StatusSet();
      this.plain.set(target, set);
    }
    return set;
  }

  /** Puts a status from the registry on a target. */
  applyStatus(target: Hittable, status: string | StatusDef, durationMs?: number): void {
    const def = typeof status === "string" ? getStatus(status) : status;
    if (def && target.active) this.statusOf(target).apply(def, this.clock.now, durationMs);
  }

  /** Call every frame: damage over time ticks, and the overlay art follows each afflicted target. */
  update(): void {
    const now = this.clock.now;
    for (const t of this.targets()) {
      const set = t.statuses ?? this.plain.get(t);
      if (!set) continue;
      for (const tick of set.tick(now)) {
        if (!t.active) break;
        const c = t.hitCircle();
        if (t.takeHit({ kind: "blast", dx: 0, dy: 0, amount: tick.amount, crit: false, kx: 0, ky: 0, stunMs: 0 })) this.floatText(c.x + (this.rng() - 0.5) * 20, c.y - c.r, String(tick.amount), tick.color, 16);
      }
      const art = t.active ? set.overlay(now) : null;
      let sprite = this.overlays.get(t);
      if (!art) {
        sprite?.setVisible(false);
        continue;
      }
      if (!sprite) {
        sprite = this.scene.add.sprite(0, 0, ITEMS_ATLAS).setScale(ITEM_SCALE * 1.5);
        this.overlays.set(t, sprite);
      }
      const c = t.hitCircle();
      // Sticky and greased pool at the feet; the confused swirl sits over the head.
      const top = art.includes("confused");
      sprite.setVisible(true).setPosition(c.x, top ? c.y - c.r - 14 : c.y + c.r * 0.4).setDepth(t.y + (top ? 2 : 1));
      if (sprite.anims.currentAnim?.key !== itemAnim(art)) sprite.play({ key: itemAnim(art), repeat: -1 });
    }
    // Targets that are gone take their overlay and their statuses with them.
    for (const [t, sprite] of this.overlays) {
      if (t.active) continue;
      sprite.destroy();
      this.overlays.delete(t);
      this.plain.delete(t);
    }
  }

  /** One weapon hit on one target: rolls the crit, pushes it away along (dirX, dirY), shows the number, runs the weapon's on-hit hooks. */
  hit(target: Hittable, weapon: WeaponDef, dirX: number, dirY: number, knockback: number, stunMs = 0, kind: HitKind = "bullet", opts: HitOpts = {}): boolean {
    const mods = this.mods();
    const base = Math.max(1, Math.round(weapon.damage * (kind === "melee" ? mods.meleeMult : 1) * (opts.mult ?? 1)));
    const { amount, crit } = rollDamage(base, weapon.critChance + mods.critBonus, this.rng);
    const len = Math.hypot(dirX, dirY) || 1;
    const dx = dirX / len, dy = dirY / len;
    const c = target.hitCircle();
    if (!target.takeHit({ kind, dx, dy, amount, crit, kx: dx * knockback, ky: dy * knockback, stunMs })) return false;
    const marked = Boolean(opts.label);
    this.number(c.x, c.y - c.r, amount, crit || marked);
    if (opts.label) this.floatText(c.x, c.y - c.r - 26, opts.label, "#f87171", 20);
    if (weapon.fx?.hit) this.fx(weapon.fx.hit, c.x, c.y);
    else this.onImpact(c.x + (this.rng() - 0.5) * c.r, c.y + (this.rng() - 0.5) * c.r);
    sfx(this.scene, "hit");
    if (crit || marked) this.onCrit();
    if (opts.hooks !== false) this.runHooks(target, weapon, dx, dy);
    return true;
  }

  /** The weapon's chain and status hooks (the per-shot ones are decided when the shot is fired). */
  private runHooks(target: Hittable, weapon: WeaponDef, dx: number, dy: number): void {
    const now = this.clock.now;
    for (const hook of weapon.onHit ?? []) {
      if (hook.kind === "status") {
        const key = `${weapon.id}:${hook.status}`;
        if (hook.cooldownMs !== undefined) {
          if (now < (this.hookReadyAt.get(key) ?? 0)) continue;
          this.hookReadyAt.set(key, now + hook.cooldownMs);
        }
        const fresh = !this.statusOf(target).hasStatus(hook.status, now);
        this.applyStatus(target, hook.status, hook.durationMs);
        if (hook.sound && (fresh || hook.cooldownMs !== undefined)) this.onCue(hook.sound);
      } else if (hook.kind === "chain") {
        const from = target.hitCircle();
        const others = this.targets().filter((o) => o !== target)
          .map((o) => ({ o, c: o.hitCircle() }))
          .map((e) => ({ ...e, d: Math.hypot(e.c.x - from.x, e.c.y - from.y) }))
          .filter((e) => e.d <= hook.rangePx)
          .sort((a, b) => a.d - b.d)
          .slice(0, hook.targets);
        for (const e of others) {
          if (!this.hit(e.o, weapon, dx, dy, 0, 0, "bullet", { mult: hook.damageMult, hooks: false })) continue;
          this.bolt(from, e.c, hook.art);
          if (hook.sound) this.onCue(hook.sound);
        }
      }
    }
  }

  /** A short-lived beam segment between two points (the chain arc). */
  bolt(from: { x: number; y: number }, to: { x: number; y: number }, art: string, ms = 90): void {
    const frame = this.scene.textures.get(itemTex(art)).has(art) ? art : `${art}_00`;
    const len = Math.hypot(to.x - from.x, to.y - from.y);
    const img = this.scene.add.image(from.x, from.y, itemTex(frame), frame).setOrigin(0, 0.5).setDepth(1e6).setRotation(Math.atan2(to.y - from.y, to.x - from.x));
    img.setDisplaySize(len, img.height * ITEM_SCALE * 1.6);
    this.scene.tweens.add({ targets: img, alpha: 0, duration: ms, delay: 40, onComplete: () => img.destroy() });
  }

  /** A flat hit with no weapon behind it (a summon's strike, a turned enemy bullet): no crit roll, goes through shields. */
  strike(target: Hittable, amount: number, dirX: number, dirY: number, knockback = 160, big = true): boolean {
    if (!target.active) return false;
    const len = Math.hypot(dirX, dirY) || 1;
    const dx = dirX / len, dy = dirY / len;
    const c = target.hitCircle();
    if (!target.takeHit({ kind: "blast", dx, dy, amount, crit: false, kx: dx * knockback, ky: dy * knockback, stunMs: 0 })) return false;
    this.number(c.x, c.y - c.r, amount, big);
    this.onImpact(c.x, c.y);
    sfx(this.scene, "hit");
    return true;
  }

  /** Floating damage number: white, or bigger and yellow for a crit. */
  number(x: number, y: number, amount: number, crit: boolean): void {
    this.floatText(x + (this.rng() - 0.5) * 24, y, String(amount), crit ? "#fde047" : "#ffffff", crit ? 32 : 24);
  }

  floatText(x: number, y: number, text: string, color: string, size = 18): void {
    const t = this.scene.add.text(x, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "bold", color, stroke: "#000000", strokeThickness: 4 }).setOrigin(0.5).setDepth(2e6);
    this.scene.tweens.add({ targets: t, y: y - 48, alpha: 0, scale: 1.12, duration: 620, ease: "Quad.easeOut", onComplete: () => t.destroy() });
  }

  /** Plays a one-shot effect from the items atlas (muzzle flash, hit spark...). */
  fx(anim: string, x: number, y: number, rotation = 0, scale = ITEM_SCALE): void {
    const s = this.fxPool.get(x, y, ITEMS_ATLAS) as Phaser.GameObjects.Sprite | null;
    if (!s) return;
    s.setActive(true).setVisible(true).setPosition(x, y).setRotation(rotation).setScale(scale).setDepth(1e6).setAlpha(1);
    // Always once, even for art that is marked as a loop.
    s.play({ key: itemAnim(anim), repeat: 0 });
    // Set after the frame is: atlas frames carry their own pivot. Most effects are centred.
    const origin = FX_ORIGINS.find(([prefix]) => anim.startsWith(prefix));
    s.setOrigin(origin?.[1] ?? 0.5, origin?.[2] ?? 0.5);
    s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.fxPool.killAndHide(s));
  }

  /** Area damage: every target and breakable prop in the radius, pushed away from the centre. */
  explode(x: number, y: number, radius: number, weapon: WeaponDef, knockback: number): void {
    // The explosion art is 192px across; size it to the blast.
    this.fx("fx/explosion", x, y, 0, (radius * 2.4) / 192);
    shake(this.scene, 120, 0.006);
    sfx(this.scene, "explosion");
    this.onAreaBlast(x, y, radius);
    for (const t of this.targets()) {
      const c = t.hitCircle();
      if (Phaser.Math.Distance.Between(x, y, c.x, c.y) <= radius + c.r) this.hit(t, weapon, c.x - x, c.y - y, knockback, 0, "blast");
    }
    for (const p of this.props.breakablesNear(x, y, radius + 24)) this.props.damage(p, PROP_HP);
  }

  /** An explosion that is nobody's weapon (an exploding enemy): hurts enemies, breakable props and the player. */
  boom(x: number, y: number, radius: number, damage: number, draw = true): void {
    if (draw) this.fx("fx/explosion", x, y, 0, (radius * 2.4) / 192);
    shake(this.scene, 120, 0.006);
    sfx(this.scene, "explosion");
    this.onAreaBlast(x, y, radius);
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
