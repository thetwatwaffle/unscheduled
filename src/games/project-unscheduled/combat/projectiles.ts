/** The player's bullets: a pool of arcade bodies that hit walls, props and targets. */
import * as Phaser from "phaser";
import { ITEMS_ATLAS } from "../assetManifest";
import { BUFF_BLAST_RADIUS, BULLET_HEIGHT, ITEM_SCALE } from "../config";
import type { Prop, PropSystem } from "../dungeon/props";
import { baseMods, type RunMods } from "../run";
import type { ProjectileDef, WeaponDef } from "../weapons";
import type { DamageSystem, Hittable } from "./damage";
import { bounce } from "./rules";
import { sweepSteps } from "./sweep";

/** How long a plunger stays stuck in a wall. */
const STICK_MS = 1500;

class Bullet extends Phaser.Physics.Arcade.Sprite {
  weapon!: WeaponDef;
  proj!: ProjectileDef;
  pierceLeft = 0;
  bounceLeft = 0;
  travelLeft = Infinity;
  stuck = false;
  /** Where it was at the end of the last frame. */
  lastX = 0;
  lastY = 0;
  /** The prop it was fired from inside (the player stood against it); ignored until the bullet is clear of it. */
  ignore: Prop | null = null;
  /** Targets already hit by this bullet (piercing shots hit each one once). */
  readonly seen = new Set<Hittable>();
}

export class ProjectileSystem {
  readonly group: Phaser.Physics.Arcade.Group;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly blocked: (x: number, y: number) => boolean,
    private readonly props: PropSystem,
    private readonly damage: DamageSystem,
    /** The run's buffs (extra bounces, exploding bullets). */
    private readonly mods: () => RunMods = baseMods,
  ) {
    this.group = scene.physics.add.group({ classType: Bullet, maxSize: 160, allowGravity: false });
  }

  /** Launches one projectile of a weapon from (x, y) along angle. */
  fire(x: number, y: number, angle: number, weapon: WeaponDef): void {
    const proj = weapon.projectile;
    if (!proj || proj.beam) return;
    const b = this.group.get(x, y, ITEMS_ATLAS, `proj/${proj.type}`) as Bullet | null;
    if (!b) return;
    b.weapon = weapon;
    b.proj = proj;
    b.pierceLeft = proj.pierce;
    b.bounceLeft = proj.bounce + this.mods().bounce;
    b.travelLeft = proj.range ?? Infinity;
    b.stuck = false;
    b.lastX = x;
    b.lastY = y;
    b.ignore = this.props.bulletBlockerAt(x, y) ?? null;
    b.seen.clear();
    this.scene.tweens.killTweensOf(b);
    b.enableBody(true, x, y, true, true);
    b.setFrame(`proj/${proj.type}`).setScale(ITEM_SCALE).setRotation(angle).setAlpha(1);
    // A small round body in the middle of the 64px frame.
    (b.body as Phaser.Physics.Arcade.Body).setCircle(8, 24, 24);
    b.setVelocity(Math.cos(angle) * proj.speed, Math.sin(angle) * proj.speed);
  }

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    const targets = this.damage.targets();
    for (const child of this.group.getChildren()) {
      const b = child as Bullet;
      if (!b.active || b.stuck) continue;
      b.setDepth(b.y + BULLET_HEIGHT);
      const body = b.body as Phaser.Physics.Arcade.Body;
      const vx = body.velocity.x, vy = body.velocity.y;

      b.travelLeft -= Math.hypot(vx, vy) * dt;
      if (b.travelLeft <= 0) {
        this.kill(b);
        continue;
      }
      // Walk the path covered this frame in short steps: walls, props and targets are tested at each one.
      const toX = b.x, toY = b.y;
      const steps = sweepSteps(Math.hypot(toX - b.lastX, toY - b.lastY));
      const stepDt = dt / steps;
      let moved = true;
      for (let i = 1; i <= steps && moved; i++) {
        b.setPosition(b.lastX + ((toX - b.lastX) * i) / steps, b.lastY + ((toY - b.lastY) * i) / steps);
        if (b.ignore && !b.ignore.rect.contains(b.x, b.y)) b.ignore = null;
        // A wall, a prop or a target ended (or turned) the flight: the rest of the path is not flown.
        if (this.hitWorld(b, vx, vy, stepDt) || this.hitTargets(b, targets, vx, vy)) moved = false;
      }
      b.lastX = b.x;
      b.lastY = b.y;
    }
  }

  /** Walls are tested at ground level under the bullet; props where they are drawn. */
  private solidAt(x: number, y: number, ignore: Prop | null = null): boolean {
    if (this.blocked(x, y + BULLET_HEIGHT)) return true;
    const prop = this.props.bulletBlockerAt(x, y);
    return prop !== undefined && prop !== ignore;
  }

  private hitWorld(b: Bullet, vx: number, vy: number, dt: number): boolean {
    if (!this.solidAt(b.x, b.y, b.ignore)) return false;
    const prop = this.props.bulletBlockerAt(b.x, b.y);
    const px = b.x - vx * dt, py = b.y - vy * dt;
    if (b.proj.explodeRadius > 0) {
      this.damage.explode(px, py, b.proj.explodeRadius, b.weapon, b.proj.knockback);
      this.kill(b, false);
    } else if (b.bounceLeft > 0) {
      b.bounceLeft -= 1;
      const v = bounce(vx, vy, this.solidAt(b.x, py), this.solidAt(px, b.y));
      b.setPosition(px, py).setVelocity(v.x, v.y).setRotation(Math.atan2(v.y, v.x));
      this.damage.fx("fx/hit_spark", px, py);
    } else if (b.proj.sticks && !prop) {
      b.stuck = true;
      b.setVelocity(0, 0);
      this.scene.tweens.add({ targets: b, alpha: 0, delay: STICK_MS, duration: 250, onComplete: () => this.kill(b, false) });
    } else {
      this.kill(b);
    }
    if (prop && b.proj.explodeRadius === 0) this.props.damage(prop, 1);
    return true;
  }

  /** Returns true when the bullet was used up. */
  private hitTargets(b: Bullet, targets: Hittable[], vx: number, vy: number): boolean {
    for (const t of targets) {
      if (!t.active || b.seen.has(t)) continue;
      const c = t.hitCircle();
      if (Phaser.Math.Distance.Between(b.x, b.y, c.x, c.y) > c.r + 8) continue;
      if (b.proj.explodeRadius > 0) {
        this.damage.explode(b.x, b.y, b.proj.explodeRadius, b.weapon, b.proj.knockback);
        this.kill(b, false);
        return true;
      }
      b.seen.add(t);
      this.damage.hit(t, b.weapon, vx, vy, b.proj.knockback);
      this.damage.fx("fx/hit_spark", b.x, b.y);
      if (this.damage.rng() < this.mods().explodeChance) {
        this.damage.explode(b.x, b.y, BUFF_BLAST_RADIUS, b.weapon, 200);
        this.kill(b, false);
        return true;
      }
      if (b.pierceLeft <= 0) {
        this.kill(b, false);
        return true;
      }
      b.pierceLeft -= 1;
    }
    return false;
  }

  private kill(b: Bullet, spark = true): void {
    if (spark) this.damage.fx("fx/hit_spark", b.x, b.y);
    b.disableBody(true, true);
  }
}
