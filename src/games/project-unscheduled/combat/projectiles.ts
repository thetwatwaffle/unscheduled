/** The player's bullets: a pool of arcade bodies that hit walls, props and targets. */
import * as Phaser from "phaser";
import { itemAnim, itemTex } from "../assetManifest";
import { BUFF_BLAST_RADIUS, BULLET_HEIGHT, ITEM_SCALE } from "../config";
import type { Prop, PropSystem } from "../dungeon/props";
import { baseMods, type RunMods } from "../run";
import type { ProjectileDef, WeaponDef } from "../weapons";
import {
  CINNAMON_FLIGHT_FRAME_MS,
  CINNAMON_IMPACT_MS,
  cinnamonDirectionalFrame,
  cinnamonFlightFrame,
  cinnamonImpactFrame,
  weaponNeon,
  WEAPONS_ATLAS_KEY,
} from "../weaponsAtlas";
import type { DamageSystem, Hittable } from "./damage";
import type { NeonFx } from "./neonFx";
import { bounce, type ShotMods } from "./rules";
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
  /** What this particular shot carries (a headshot, an orbiting star). */
  mods: ShotMods | null = null;
  cinnamon = false;
  impacting = false;
  flightMs = 0;
  impactMs = 0;
  impactAngle = 0;
}

/** A projectile circling the target it hit, hitting it again every interval. */
interface Orbit { target: Hittable; weapon: WeaponDef; sprite: Phaser.GameObjects.Sprite; hitsLeft: number; intervalMs: number; radius: number; waitMs: number; angle: number }

/** Frame of a projectile: its animation's first frame, or proj/<type>. */
const projFrame = (proj: ProjectileDef): string => (proj.anim ? `${proj.anim}_00` : `proj/${proj.type}`);

export class ProjectileSystem {
  readonly group: Phaser.Physics.Arcade.Group;
  /** Called where a projectile that leaves a floor hazard lands. */
  onPuddle: (hazard: string, x: number, y: number) => void = () => undefined;
  private orbits: Orbit[] = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly blocked: (x: number, y: number) => boolean,
    private readonly props: PropSystem,
    private readonly damage: DamageSystem,
    /** The run's buffs (extra bounces, exploding bullets). */
    private readonly mods: () => RunMods = baseMods,
    private readonly neon: NeonFx | null = null,
    private readonly shotTint: () => number = () => 0xff4d4d,
  ) {
    this.group = scene.physics.add.group({ classType: Bullet, maxSize: 160, allowGravity: false });
  }

  /** Launches one projectile of a weapon from (x, y) along angle. */
  fire(x: number, y: number, angle: number, weapon: WeaponDef, mods: ShotMods | null = null): void {
    const proj = weapon.projectile;
    if (!proj || proj.beam) return;
    const frame = projFrame(proj);
    const cinnamon = weapon.id === "cinnamon_roll_randy" && this.scene.textures.exists(WEAPONS_ATLAS_KEY);
    const b = this.group.get(x, y, cinnamon ? WEAPONS_ATLAS_KEY : itemTex(frame), cinnamon ? "cinnamon_arrow_flight_0" : frame) as Bullet | null;
    if (!b) return;
    b.mods = mods;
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
    b.cinnamon = cinnamon;
    b.impacting = false;
    b.flightMs = 0;
    b.impactMs = 0;
    b.impactAngle = angle;
    this.scene.tweens.killTweensOf(b);
    b.enableBody(true, x, y, true, true);
    b.anims.stop();
    if (!b.cinnamon) {
      b.setTexture(itemTex(frame), frame).setScale(ITEM_SCALE * (mods?.orbit ? 1.7 : 1.35)).setRotation(angle).setAlpha(1);
      if (mods?.label) b.setTint(0xff6b6b);
      else b.setTint(weaponNeon(weapon.id) ?? this.shotTint());
      if (proj.anim) b.play({ key: itemAnim(proj.anim), repeat: -1 });
    }
    b.setVelocity(Math.cos(angle) * proj.speed, Math.sin(angle) * proj.speed);
    if (b.cinnamon) this.paintCinnamon(b);
    // A small round body in the middle of the art.
    const body = b.body as Phaser.Physics.Arcade.Body;
    if (b.cinnamon) body.setCircle(8, Math.max(0, b.width / 2 - 8), Math.max(0, b.height / 2 - 8));
    else body.setCircle(8, 24, 24);
  }

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    const targets = this.damage.targets();
    this.updateOrbits(deltaMs);
    for (const child of this.group.getChildren()) {
      const b = child as Bullet;
      if (!b.active) continue;
      if (b.impacting) {
        b.impactMs += deltaMs;
        this.tickCinnamonImpact(b);
        continue;
      }
      if (b.stuck) continue;
      b.setDepth(b.y + BULLET_HEIGHT);
      const tint = weaponNeon(b.weapon.id) ?? this.shotTint();
      this.neon?.shotHalo(b.x, b.y, tint, 34);
      this.neon?.trail(b.x, b.y, tint);
      if (b.cinnamon) {
        b.flightMs += deltaMs;
        this.paintCinnamon(b);
      }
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
    const prop = this.props.bulletBlockerAt(x, y) ?? this.props.hazardAt(x, y);
    return prop !== undefined && prop !== ignore;
  }

  private hitWorld(b: Bullet, vx: number, vy: number, dt: number): boolean {
    if (!this.solidAt(b.x, b.y, b.ignore)) return false;
    const prop = this.props.bulletBlockerAt(b.x, b.y) ?? this.props.hazardAt(b.x, b.y);
    const px = b.x - vx * dt, py = b.y - vy * dt;
    if (b.proj.explodeRadius > 0) {
      this.damage.explode(px, py, b.proj.explodeRadius, b.weapon, b.proj.knockback);
      if (b.proj.puddle) this.onPuddle(b.proj.puddle, px, py + BULLET_HEIGHT);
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
        if (b.proj.puddle) this.onPuddle(b.proj.puddle, t.x, t.y);
        this.kill(b, false);
        return true;
      }
      b.seen.add(t);
      const landed = this.damage.hit(t, b.weapon, vx, vy, b.proj.knockback, 0, "bullet", { mult: b.mods?.mult ?? 1, label: b.mods?.label ?? null });
      // The spark is drawn by the hit itself (the weapon's own art, or the target's).
      if (b.proj.puddle) this.onPuddle(b.proj.puddle, t.x, t.y);
      if (landed && b.mods?.orbit && t.active) {
        this.startOrbit(b, t);
        this.kill(b, false);
        return true;
      }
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
    if (b.cinnamon && !b.impacting) {
      this.beginCinnamonImpact(b);
      return;
    }
    if (spark) {
      this.damage.fx(b.weapon.fx?.hit ?? "fx/hit_spark", b.x, b.y);
      if (b.proj.puddle) this.onPuddle(b.proj.puddle, b.x, b.y + BULLET_HEIGHT);
    }
    b.anims.stop();
    b.disableBody(true, true);
  }

  private paintCinnamon(b: Bullet): void {
    const body = b.body as Phaser.Physics.Arcade.Body;
    const angle = Math.atan2(body.velocity.y, body.velocity.x);
    b.impactAngle = angle;
    const flight = cinnamonFlightFrame(b.flightMs);
    const cardinal = cinnamonDirectionalFrame(angle);
    const frame = cardinal && Math.floor(b.flightMs / CINNAMON_FLIGHT_FRAME_MS) % 2 === 0 ? cardinal : flight;
    b.clearTint();
    b.setTexture(WEAPONS_ATLAS_KEY, frame).setScale(ITEM_SCALE * 1.15).setRotation(cardinal && frame === cardinal ? 0 : angle).setAlpha(1);
  }

  private beginCinnamonImpact(b: Bullet): void {
    b.impacting = true;
    b.impactMs = 0;
    b.setVelocity(0, 0);
    const body = b.body as Phaser.Physics.Arcade.Body | null;
    body?.stop();
    b.disableBody(false, false);
    this.tickCinnamonImpact(b);
  }

  private tickCinnamonImpact(b: Bullet): void {
    if (b.impactMs >= CINNAMON_IMPACT_MS) {
      b.impacting = false;
      b.cinnamon = false;
      this.kill(b, false);
      return;
    }
    const frame = cinnamonImpactFrame(b.impactMs);
    b.setTexture(WEAPONS_ATLAS_KEY, frame).setRotation(b.impactAngle).setDepth(b.y + BULLET_HEIGHT);
  }

  private startOrbit(b: Bullet, target: Hittable): void {
    const o = b.mods?.orbit;
    if (!o) return;
    const frame = projFrame(b.proj);
    const sprite = this.scene.add.sprite(b.x, b.y, itemTex(frame), frame).setScale(ITEM_SCALE * 1.3).setDepth(1e6);
    if (b.proj.anim) sprite.play({ key: itemAnim(b.proj.anim), repeat: -1 });
    this.orbits.push({ target, weapon: b.weapon, sprite, hitsLeft: o.hits, intervalMs: o.intervalMs, radius: o.radiusPx, waitMs: o.intervalMs, angle: Math.atan2(b.y - target.y, b.x - target.x) });
  }

  /** Orbiting projectiles circle their target and hit it again every interval until their hits are used up. */
  private updateOrbits(deltaMs: number): void {
    for (const o of this.orbits) {
      if (!o.target.active || o.hitsLeft <= 0) {
        o.sprite.destroy();
        o.hitsLeft = 0;
        continue;
      }
      const c = o.target.hitCircle();
      o.angle += (deltaMs / 1000) * 14;
      o.sprite.setPosition(c.x + Math.cos(o.angle) * o.radius, c.y + Math.sin(o.angle) * o.radius * 0.7);
      o.waitMs -= deltaMs;
      if (o.waitMs > 0) continue;
      o.waitMs += o.intervalMs;
      o.hitsLeft -= 1;
      this.damage.hit(o.target, o.weapon, -Math.sin(o.angle), Math.cos(o.angle), 0, 0, "bullet", { hooks: false });
    }
    this.orbits = this.orbits.filter((o) => o.hitsLeft > 0 && o.target.active || (o.sprite.destroy(), false));
  }
}
