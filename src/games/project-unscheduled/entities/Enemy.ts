/**
 * One enemy on the map: its body, health, hit reactions and animations. What
 * it does each frame comes from its behavior preset (behaviors/), which sees
 * it only through the Agent interface.
 */
import * as Phaser from "phaser";
import type { Agent, Memory } from "../behaviors/types";
import type { Clock } from "../clock";
import type { Hit, Hittable } from "../combat/damage";
import { shieldBlocks } from "../combat/rules";
import { StatusSet } from "../combat/status";
import { BULLET_HEIGHT, SPEED_SCALE } from "../config";
import { dirFromVector, type Dir8 } from "../directions";
import { enemyAnimId, hasSheet, resolveEnemyAnim, type EnemyDef } from "../enemies";
import { makeHeld, placeHeld } from "../placeholders/enemies";

/** Arrival: this long invulnerable and unable to act. */
export const SPAWN_MS = 600;
/** After a push the enemy slides this long before it steers again. */
const KNOCK_MS = 140;
const BAR_W = 44;

export interface EnemyHooks {
  /** A bullet bounced off a shield at this point. */
  blocked(x: number, y: number): void;
  /** The enemy just died (drops, explosion, wave count). */
  died(enemy: Enemy): void;
}

export class Enemy extends Phaser.Physics.Arcade.Sprite implements Hittable, Agent {
  hp: number;
  aim = Math.PI / 2;
  warn = false;
  mem: Memory = {};
  /** Status effects on this enemy (slow, damage over time, confused, disarmed, sliding). */
  readonly statuses = new StatusSet();
  private readonly baseSpeed: number;
  private sliding = false;
  dead = false;
  /** The summoner that called this one in, if any. */
  summonedBy: Enemy | null = null;
  private readonly sheet: boolean;
  private readonly held: Phaser.GameObjects.Rectangle[];
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly baseScale: number;
  private dir: Dir8 = "S";
  private want = { x: 0, y: 0 };
  private readonly spawnUntil: number;
  private stunUntil = 0;
  private knockUntil = 0;
  private flashUntil = 0;
  private animLockUntil = 0;
  private damaged = false;

  constructor(scene: Phaser.Scene, x: number, y: number, readonly def: EnemyDef, readonly roomId: number, private readonly hooks: EnemyHooks, private readonly clock: Clock) {
    super(scene, x, y, def.sprite.key, 0);
    this.hp = def.hp;
    this.baseSpeed = def.speed * SPEED_SCALE;
    this.sheet = hasSheet(def) && scene.textures.get(def.sprite.key).frameTotal > 2;
    this.baseScale = def.sprite.scale;
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, def.sprite.originY).setScale(this.baseScale);
    if (def.sprite.tint !== undefined) this.setTint(def.sprite.tint);
    // A small box around the feet, like the player (sizes are in unscaled frame pixels).
    const bw = 30 / this.baseScale, bh = 18 / this.baseScale;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(bw, bh);
    body.setOffset((this.width - bw) / 2, this.height * def.sprite.originY - bh);
    this.held = this.sheet ? [] : makeHeld(scene, def);
    this.bar = scene.add.graphics();
    // Arrival: fade in; it cannot be hurt or act until it has landed.
    this.spawnUntil = clock.now + SPAWN_MS;
    this.mem.nextFire = this.spawnUntil + 300 + Math.random() * (def.attack?.cooldownMs ?? 800);
    this.setAlpha(0);
    scene.tweens.add({ targets: this, alpha: 1, duration: SPAWN_MS });
    this.playAnim("idle");
  }

  /** Top speed right now: slows cut it. */
  get speed(): number {
    return this.baseSpeed * this.statuses.speedMult(this.clock.now);
  }

  /** Disarmed enemies cannot fire. */
  get disarmed(): boolean {
    return this.statuses.has("disarmed", this.clock.now);
  }

  /** Confused enemies go for their own side. */
  get confused(): boolean {
    return this.statuses.has("confused", this.clock.now);
  }

  /** How long after the attack animation starts the shot leaves, ms: the sheet's fireFrame, or at once. */
  fireDelay(): number {
    const frame = this.def.sprite.fireFrame;
    const key = this.sheet && frame ? resolveEnemyAnim(this.def, "attack", this.dir) : null;
    const anim = key ? this.def.sprite.anims[key] : undefined;
    return anim && frame ? (Math.min(frame, anim.frames - 1) / anim.fps) * 1000 : 0;
  }

  get hitWall(): boolean {
    const b = (this.body as Phaser.Physics.Arcade.Body).blocked;
    return !b.none;
  }

  /** Height of the drawn figure (the frame has empty space above it). */
  private get figureHeight(): number {
    return this.displayHeight * (this.sheet ? 0.62 : 0.86);
  }

  hitCircle(): { x: number; y: number; r: number } {
    const h = this.figureHeight;
    return { x: this.x, y: this.y - h / 2, r: Math.max(16, h * 0.32) };
  }

  /** Where its bullets leave from. */
  muzzle(): { x: number; y: number } {
    return { x: this.x + Math.cos(this.aim) * 26, y: this.y - BULLET_HEIGHT + Math.sin(this.aim) * 18 };
  }

  /** Can it move and attack right now? (Not while arriving, stunned or dead.) */
  canAct(now: number): boolean {
    return !this.dead && now >= this.spawnUntil && now >= this.stunUntil;
  }

  move(vx: number, vy: number): void {
    this.want.x = vx;
    this.want.y = vy;
  }

  stun(now: number, ms: number): void {
    this.stunUntil = Math.max(this.stunUntil, now + ms);
    this.warn = false;
  }

  takeHit(hit: Hit): boolean {
    const now = this.clock.now;
    if (this.dead || now < this.spawnUntil) return false;
    const arc = this.def.behaviorParams.shieldArcDeg;
    if (arc && hit.kind === "bullet" && shieldBlocks(this.aim, arc, hit.dx, hit.dy)) {
      const c = this.hitCircle();
      this.hooks.blocked(c.x + Math.cos(this.aim) * c.r, c.y + Math.sin(this.aim) * c.r);
      return false;
    }
    this.hp -= hit.amount;
    this.damaged = true;
    this.flashUntil = now + 70;
    // A sheet may supply hit_<dir4>; if it does, play it once before returning to idle/run.
    const hitKey = this.sheet ? resolveEnemyAnim(this.def, "hit", this.dir) : null;
    if (hitKey) {
      const anim = this.def.sprite.anims[hitKey];
      this.animLockUntil = now + ((anim?.frames ?? 1) / (anim?.fps ?? 10)) * 1000;
      this.anims.play(enemyAnimId(this.def, hitKey), false);
    }
    this.push(hit.kx, hit.ky);
    if (hit.stunMs > 0) this.stun(now, hit.stunMs);
    if (this.hp <= 0) this.die();
    return true;
  }

  /** Shoves the enemy (world pixels per second), less so the more it resists knockback. */
  push(kx: number, ky: number): void {
    const keep = 1 - Phaser.Math.Clamp(this.def.knockbackResist, 0, 1);
    if (this.dead || keep <= 0 || (kx === 0 && ky === 0)) return;
    this.setVelocity(kx * keep, ky * keep);
    this.knockUntil = this.clock.now + KNOCK_MS;
  }

  /** Plays the attack animation once (sheets only). */
  playAttack(now: number): void {
    const key = this.sheet ? resolveEnemyAnim(this.def, "attack", this.dir) : null;
    if (!key) return;
    const a = this.def.sprite.anims[key];
    this.animLockUntil = now + ((a?.frames ?? 1) / (a?.fps ?? 12)) * 1000;
    this.anims.play(enemyAnimId(this.def, key), false);
  }

  /** Called every frame after the behavior: applies movement and updates the look. */
  tick(now: number): void {
    if (this.dead) return;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const acting = this.canAct(now);
    const slide = this.statuses.has("slide", now);
    if (slide && !this.sliding) {
      // Greased: off it goes in a random direction, bouncing off whatever it meets.
      const a = Math.random() * Math.PI * 2;
      body.setBounce(1, 1).setVelocity(Math.cos(a) * 260, Math.sin(a) * 260);
    } else if (!slide && this.sliding) body.setBounce(0, 0);
    this.sliding = slide;
    if (slide) {
      // Low friction: it keeps drifting and steers only a little.
      body.setVelocity(body.velocity.x * 0.99 + this.want.x * 0.02, body.velocity.y * 0.99 + this.want.y * 0.02);
    } else if (now >= this.knockUntil) {
      if (acting) body.setVelocity(this.want.x, this.want.y);
      else body.setVelocity(0, 0);
    }
    this.setDepth(this.y);
    const moving = acting && Math.hypot(this.want.x, this.want.y) > 8;

    // Face where it aims when it has something to aim, otherwise where it walks.
    const facing = this.def.attack || !moving ? dirFromVector(Math.cos(this.aim), Math.sin(this.aim)) : dirFromVector(this.want.x, this.want.y);
    this.dir = facing ?? this.dir;
    if (this.sheet) {
      if (now >= this.animLockUntil) this.playAnim(moving ? "run" : "idle");
    } else {
      // Placeholder: a little bob while moving, mirrored to face left or right.
      this.setFlipX(Math.cos(this.aim) < 0);
      this.setScale(this.baseScale, this.baseScale * (moving ? 1 + Math.sin(now / 70) * 0.05 : 1));
      placeHeld(this.held, this.x, this.y - this.figureHeight * 0.42, this.aim, this.depth);
    }

    // Warnings (wind-up, lit fuse) flash red and shake; a stun wobbles; a fresh hit flashes white.
    const stunned = now < this.stunUntil;
    this.setAngle(this.warn ? Math.sin(now / 22) * 7 : stunned || slide ? Math.sin(now / 40) * 9 : 0);
    if (now < this.flashUntil) this.setTintFill(0xffffff);
    else if (this.warn && Math.floor(now / 80) % 2 === 0) this.setTint(0xff4d4d);
    else if (this.def.sprite.tint !== undefined) this.setTint(this.def.sprite.tint);
    else this.clearTint();

    // Health bar: only once it has been hurt.
    this.bar.clear();
    if (!this.damaged) return;
    const x = this.x - BAR_W / 2, y = this.y - this.figureHeight - 12;
    this.bar.setDepth(this.y + 1);
    this.bar.fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, BAR_W + 2, 6);
    this.bar.fillStyle(0xef4444, 1).fillRect(x, y, BAR_W * Phaser.Math.Clamp(this.hp / this.def.hp, 0, 1), 4);
  }

  /** Death: stop, tell the scene (drops, explosion), then the death animation or a quick poof. */
  die(): void {
    if (this.dead) return;
    this.dead = true;
    this.warn = false;
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
    this.bar.destroy();
    for (const part of this.held) part.destroy();
    this.clearTint().setAngle(0);
    this.hooks.died(this);
    const key = this.sheet ? resolveEnemyAnim(this.def, "death", this.dir) : null;
    if (key) {
      this.anims.play(enemyAnimId(this.def, key));
      this.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        this.scene?.tweens.add({ targets: this, alpha: 0, duration: 350, delay: 250, onComplete: () => this.destroy() });
      });
    } else {
      this.scene.tweens.add({ targets: this, alpha: 0, scaleX: this.baseScale * 1.3, scaleY: this.baseScale * 0.5, duration: 180, onComplete: () => this.destroy() });
    }
  }

  private playAnim(name: "idle" | "run"): void {
    if (!this.sheet) return;
    const key = resolveEnemyAnim(this.def, name, this.dir) ?? resolveEnemyAnim(this.def, "idle", this.dir);
    if (key) this.anims.play(enemyAnimId(this.def, key), true);
  }
}
