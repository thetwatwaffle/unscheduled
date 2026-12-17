/**
 * A boss on the map: its body, health, shield and the pattern cycle. Every
 * number comes from its entry in bosses.ts; this file only knows how to play
 * the four patterns (ring, charge, taskForce, spiral) and the shield phase.
 *
 * Attacks are tied to the frames of his animations (the entry's `events`): the
 * animation runs the attack, and what happens on a marked frame is in onFrame.
 */
import * as Phaser from "phaser";
import { animMs, bossAnimId, BossHealth, bossTempo, fanAngles, msUntilFrame, resolveBossAnim, ringAngles, type BossDef, type BossStatus, type PatternId } from "../bosses";
import type { Clock } from "../clock";
import type { Hit, Hittable } from "../combat/damage";
import type { EnemyShots } from "../combat/enemyShots";
import { rayDistance } from "../combat/rules";
import { BULLET_HEIGHT, SPEED_SCALE, TILE } from "../config";
import { dirFromVector, type Dir8 } from "../directions";

type Mode = "asleep" | "rest" | PatternId | "recover" | "shield" | "dead";

export interface BossHooks {
  /** The player's feet. */
  player(): { x: number; y: number };
  damagePlayer(amount: number): void;
  shots: EnemyShots;
  /** Calls in one enemy near the boss. Returns false when it could not. */
  summon(id: string): boolean;
  /** Minions of his still alive. */
  minions(): number;
  /** True where a bullet (or his charge line) stops. Ground level. */
  blocked(x: number, y: number): boolean;
  shake(ms: number, intensity: number): void;
  /** Something the scene answers with sound and effects: the slam landed, or a new phase began (shield up). */
  event(kind: "slam" | "phase", x: number, y: number): void;
  /** Health or shield changed. */
  changed(): void;
  died(): void;
}

export class Boss extends Phaser.Physics.Arcade.Sprite implements Hittable {
  readonly health: BossHealth;
  dead = false;
  private mode: Mode = "asleep";
  private dir: Dir8 = "S";
  /** When the current mode ends (or its next event is due). */
  private until = 0;
  private step = 0;
  private cycleAt = 0;
  private aim = Math.PI / 2;
  private bouncesLeft = 0;
  private spin = 0;
  private nextSummonAt = 0;
  private animLockUntil = 0;
  /** The animation name playing now (without its direction), and when it started. */
  private playing = "";
  private castAt = 0;
  /** Charge: the dash hit a wall and another dash follows / the charge ended against a wall. */
  private dashAgain = false;
  private stunned = false;
  /** Red Tape: the stream is running, and when its next shot is due. */
  private streaming = false;
  private nextShotAt = 0;
  private flashUntil = 0;
  private readonly line: Phaser.GameObjects.Graphics;
  private readonly bubble: Phaser.GameObjects.Arc;

  constructor(scene: Phaser.Scene, x: number, y: number, readonly def: BossDef, private readonly hooks: BossHooks, private readonly clock: Clock, private readonly rng: () => number = Math.random) {
    super(scene, x, y, def.sprite.key, def.sprite.anims["idle_S"]?.start ?? 0);
    this.health = new BossHealth(def);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, def.sprite.originY).setScale(def.sprite.scale);
    // A box around the feet (sizes are in unscaled frame pixels).
    const bw = 64 / def.sprite.scale, bh = 30 / def.sprite.scale;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(bw, bh);
    body.setOffset((this.width - bw) / 2, this.height * def.sprite.originY - bh);
    this.line = scene.add.graphics().setDepth(-4);
    this.bubble = scene.add.circle(x, y, 10).setStrokeStyle(5, 0x7dd3fc, 0.9).setFillStyle(0x38bdf8, 0.18).setVisible(false);
    this.on(Phaser.Animations.Events.ANIMATION_UPDATE, (_anim: Phaser.Animations.Animation, frame: Phaser.Animations.AnimationFrame) => this.onFrame(frame.index - 1));
    this.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.onAnimDone());
    this.anim("idle");
  }

  private get figureHeight(): number {
    return this.displayHeight * 0.8;
  }

  hitCircle(): { x: number; y: number; r: number } {
    const h = this.figureHeight;
    return { x: this.x, y: this.y - h / 2, r: h * 0.32 };
  }

  /** Where his bullets start: a little in from his feet, so they never begin inside a wall he is pressed against. */
  private muzzle(): { x: number; y: number } {
    return { x: this.x, y: this.y - BULLET_HEIGHT - 16 };
  }

  status(): BossStatus {
    return { title: this.def.title, hp: this.health.hp, maxHp: this.def.hp, shield: this.health.shield, shieldMax: this.def.shield.hp };
  }

  /** The intro is over: the fight starts. */
  wake(now: number): void {
    if (this.mode !== "asleep") return;
    this.rest(now, 0.6);
  }

  takeHit(hit: Hit): boolean {
    if (this.dead || this.mode === "asleep") return false;
    const now = this.clock.now;
    const result = this.health.hit(hit.amount);
    this.flashUntil = now + 70;
    if (result.dead) {
      this.die();
    } else if (result.shieldRaised) {
      this.startShield(now);
    } else if (result.shieldBroke) {
      // Shield down: he reels for a moment before the next pattern.
      this.hooks.shake(160, 0.008);
      this.setVelocity(0, 0);
      this.anim("hurt", true);
      this.mode = "recover";
      this.until = now + 900;
    } else if (hit.amount >= 10 && this.health.shield === 0 && now >= this.animLockUntil && this.mode === "rest") {
      this.anim("hurt", true);
    }
    this.hooks.changed();
    return true;
  }

  /** Call every frame while the fight is on. */
  tick(now: number): void {
    const body = this.body as Phaser.Physics.Arcade.Body;
    this.setDepth(this.y);
    this.line.clear();
    this.bubble.setVisible(this.health.shield > 0 && !this.dead);
    if (this.bubble.visible) {
      const c = this.hitCircle();
      this.bubble.setPosition(c.x, c.y).setRadius(c.r * 1.5 + Math.sin(now / 120) * 3).setDepth(this.y + 1);
    }
    if (now < this.flashUntil) this.setTintFill(0xffffff);
    else this.clearTint();
    if (this.dead || this.mode === "asleep") {
      body.setVelocity(0, 0);
      return;
    }

    const player = this.hooks.player();
    const toPlayer = Math.atan2(player.y - this.y, player.x - this.x);
    const dist = Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y);
    if (dist <= 58) {
      // During the charge only the dash itself hurts: not the wind-up, not the skid.
      if (this.mode !== "charge") this.hooks.damagePlayer(this.def.contactDamage);
      else if (this.step === 1) this.hooks.damagePlayer(this.def.patterns.charge.damage);
    }
    if (this.mode !== "charge") this.face(toPlayer);

    switch (this.mode) {
      case "rest": {
        // Stroll toward the player, but keep a few tiles away.
        const speed = dist > TILE * 3.5 ? this.def.speed * SPEED_SCALE : 0;
        body.setVelocity(Math.cos(toPlayer) * speed, Math.sin(toPlayer) * speed);
        if (now >= this.animLockUntil) this.anim(speed > 0 ? "walk" : "idle");
        if (now >= this.until) this.startPattern(now, toPlayer);
        break;
      }
      case "ring": this.tickRing(now); break;
      case "charge": this.tickCharge(now, body); break;
      case "taskForce":
        body.setVelocity(0, 0);
        if (now >= this.animLockUntil) this.rest(now);
        break;
      case "spiral": this.tickSpiral(now); break;
      case "shield":
        body.setVelocity(0, 0);
        if (now >= this.animLockUntil) this.anim("idle");
        if (now >= this.nextSummonAt) {
          // The helpers arrive when the papers leave his hand (onFrame).
          this.anim("attack_paper", true);
          this.nextSummonAt = now + this.def.shield.summonEveryMs;
        }
        // The shield breaking is handled in takeHit.
        break;
      case "recover":
        body.setVelocity(0, 0);
        if (now >= this.until) this.rest(now);
        break;
    }
  }

  // ------------------------------------------------------------ patterns

  private tempo(): number {
    return bossTempo(this.def, this.health.ratio);
  }

  private rest(now: number, scale = 1): void {
    this.mode = "rest";
    this.streaming = false;
    this.until = now + this.def.restMs * this.tempo() * scale;
  }

  private startPattern(now: number, toPlayer: number): void {
    const id = this.def.cycle[this.cycleAt % this.def.cycle.length] ?? "ring";
    this.cycleAt += 1;
    this.step = 0;
    this.streaming = false;
    this.setVelocity(0, 0);
    this.mode = id;
    if (id === "ring") {
      this.anim("attack_stamp", true);
    } else if (id === "charge") {
      this.aim = toPlayer;
      this.bouncesLeft = this.def.patterns.charge.bounces;
      this.startDash();
    } else {
      // Task Force and Red Tape both begin with the paper throw; its release frame does the rest.
      this.anim("attack_paper", true);
    }
  }

  /** A marked frame of the animation now playing came up (0-based). */
  private onFrame(frame: number): void {
    if (this.dead) return;
    const ev = this.def.sprite.events;
    const now = this.clock.now;
    if (this.playing === "attack_stamp" && this.mode === "ring") {
      if (frame === ev.attack_stamp.impact) this.slam();
      if (frame === ev.attack_stamp.shockwave && this.step === 0) this.fireRing(now);
    } else if (this.playing === "attack_paper" && frame === ev.attack_paper.release) {
      if (this.mode === "taskForce") {
        this.paperFan();
        this.summon();
      } else if (this.mode === "shield") {
        this.summon();
      } else if (this.mode === "spiral" && !this.streaming) {
        const player = this.hooks.player();
        this.streaming = true;
        this.spin = Math.atan2(player.y - this.y, player.x - this.x);
        this.nextShotAt = now;
        this.until = now + this.def.patterns.spiral.durationMs;
      }
    } else if (this.playing === "attack_charge" && this.mode === "charge") {
      if (frame === ev.attack_charge.dashStart && this.step === 0) {
        this.step = 1;
        this.setVelocity(Math.cos(this.aim) * this.def.patterns.charge.speed, Math.sin(this.aim) * this.def.patterns.charge.speed);
      } else if (frame > ev.attack_charge.dashEnd && this.step === 1) {
        // The dash frames are over: he skids to a stop.
        this.step = 2;
        this.setVelocity(0, 0);
      }
    }
  }

  /** A one-off animation finished. Only the charge waits for this. */
  private onAnimDone(): void {
    if (this.dead || this.mode !== "charge" || this.playing !== "attack_charge") return;
    const now = this.clock.now;
    this.setVelocity(0, 0);
    if (this.stunned) {
      // Out of bounces: he hit the wall for good and reels.
      this.stunned = false;
      this.mode = "recover";
      this.until = now + this.def.patterns.charge.recoverMs * this.tempo();
      this.anim("hurt", true);
    } else if (this.dashAgain) {
      this.startDash();
    } else {
      this.rest(now);
    }
  }

  /** "Regulation Ring": the warning circle fills during the wind-up; the slam and the first ring come from onFrame. */
  private tickRing(now: number): void {
    const p = this.def.patterns.ring;
    (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    const a = this.currentAnim("attack_stamp");
    const ev = this.def.sprite.events.attack_stamp;
    if (a && this.playing === "attack_stamp" && now - this.castAt < msUntilFrame(a, ev.impact)) {
      const r = p.slamRadiusTiles * TILE;
      const fill = Phaser.Math.Clamp((now - this.castAt) / Math.max(1, msUntilFrame(a, ev.windupEnd)), 0, 1);
      this.line.lineStyle(3, 0xff2d2d, 0.7).strokeCircle(this.x, this.y, r);
      this.line.fillStyle(0xff2d2d, 0.1 + fill * 0.2).fillCircle(this.x, this.y, r * fill);
    }
    // The later rings follow the first one, each turned a little.
    if (this.step >= 1 && this.step < p.rings && now >= this.until) this.fireRing(now);
    if (this.step >= p.rings && now >= this.animLockUntil) this.rest(now);
  }

  /** The gavel lands: everything close to his feet is hurt. */
  private slam(): void {
    const p = this.def.patterns.ring;
    const player = this.hooks.player();
    this.hooks.shake(220, 0.012);
    this.hooks.event("slam", this.x, this.y);
    if (Phaser.Math.Distance.Between(this.x, this.y, player.x, player.y) <= p.slamRadiusTiles * TILE) this.hooks.damagePlayer(p.slamDamage);
  }

  private fireRing(now: number): void {
    const p = this.def.patterns.ring;
    const player = this.hooks.player();
    const c = this.muzzle();
    const toPlayer = Math.atan2(player.y - this.y, player.x - this.x);
    if (this.step > 0) this.hooks.shake(90, 0.004);
    for (const a of ringAngles(p.count, toPlayer + (this.step * p.offsetDeg * Math.PI) / 180)) this.hooks.shots.fire(c.x, c.y, a, p.projectile, p.speed, p.damage, p.tint);
    this.step += 1;
    this.until = now + p.gapMs * this.tempo();
  }

  /** One dash of the charge: the wind-up frames show the warning line, the dash frames move him. step 0 = wind-up, 1 = dashing, 2 = skid. */
  private startDash(): void {
    this.step = 0;
    this.dashAgain = false;
    this.stunned = false;
    this.setVelocity(0, 0);
    this.face(this.aim);
    this.anim("attack_charge", true);
  }

  /** "Executive Order": hitting a wall mid-dash stops him and turns him for another dash, while bounces last. */
  private tickCharge(now: number, body: Phaser.Physics.Arcade.Body): void {
    const p = this.def.patterns.charge;
    if (this.step === 0) {
      body.setVelocity(0, 0);
      const a = this.currentAnim("attack_charge");
      const windup = a ? msUntilFrame(a, this.def.sprite.events.attack_charge.dashStart) : 1;
      const len = rayDistance(this.hooks.blocked, this, this.aim, TILE * 40);
      const fill = Phaser.Math.Clamp((now - this.castAt) / Math.max(1, windup), 0, 1);
      this.line.lineStyle(26, 0xff2d2d, 0.14 + fill * 0.3).lineBetween(this.x, this.y, this.x + Math.cos(this.aim) * len, this.y + Math.sin(this.aim) * len);
      return;
    }
    if (this.step !== 1) {
      body.setVelocity(0, 0);
      return;
    }
    const b = body.blocked;
    if (!b.none) {
      this.hooks.shake(140, 0.007);
      body.setVelocity(0, 0);
      this.step = 2;
      if (this.bouncesLeft <= 0) {
        this.stunned = true;
        return;
      }
      this.bouncesLeft -= 1;
      let vx = Math.cos(this.aim), vy = Math.sin(this.aim);
      if (b.left || b.right) vx = -vx;
      if (b.up || b.down) vy = -vy;
      this.aim = Math.atan2(vy, vx);
      this.dashAgain = true;
      return;
    }
    // Keep the dash going in the locked direction.
    body.setVelocity(Math.cos(this.aim) * p.speed, Math.sin(this.aim) * p.speed);
  }

  /** "Red Tape": streams of paper turning around him, started by the release frame of the throw. */
  private tickSpiral(now: number): void {
    const p = this.def.patterns.spiral;
    (this.body as Phaser.Physics.Arcade.Body).setVelocity(0, 0);
    if (!this.streaming) {
      // Safety: an animation with no release frame still ends the pattern.
      if (now >= this.animLockUntil + 200) this.rest(now);
      return;
    }
    // He keeps throwing for as long as the stream lasts.
    if (now >= this.animLockUntil) this.anim("attack_paper", true);
    while (now >= this.nextShotAt && this.nextShotAt < this.until) {
      const c = this.muzzle();
      for (const a of ringAngles(p.arms, this.spin)) this.hooks.shots.fire(c.x, c.y, a, p.projectile, p.speed, p.damage, p.tint);
      this.spin += (p.turnDeg * Math.PI) / 180;
      this.nextShotAt += p.everyMs * this.tempo();
    }
    if (now >= this.until) this.rest(now);
  }

  /** A fan of papers thrown at the player. */
  private paperFan(): void {
    const f = this.def.patterns.taskForce.fan;
    const player = this.hooks.player();
    const c = this.muzzle();
    for (const a of fanAngles(f.count, Math.atan2(player.y - this.y, player.x - this.x), f.spreadDeg)) this.hooks.shots.fire(c.x, c.y, a, f.projectile, f.speed, f.damage, f.tint);
  }

  /** "Task Force": calls in a few enemies from the registry, up to the most he may have alive. */
  private summon(): void {
    const p = this.def.patterns.taskForce;
    const want = p.count[0] + Math.floor(this.rng() * (p.count[1] - p.count[0] + 1));
    const room = Math.max(0, p.maxAlive - this.hooks.minions());
    for (let i = 0; i < Math.min(want, room); i++) {
      const id = p.ids[i % p.ids.length];
      if (id) this.hooks.summon(id);
    }
  }

  /** "Bureaucratic Shield": whatever he was doing stops; he stands behind the shield and calls for help. */
  private startShield(now: number): void {
    this.hooks.shake(160, 0.008);
    this.hooks.event("phase", this.x, this.y);
    this.setVelocity(0, 0);
    this.mode = "shield";
    this.streaming = false;
    this.dashAgain = false;
    this.stunned = false;
    // The stamp raises the shield (no slam here); the first call for help follows it.
    this.anim("attack_stamp", true);
    this.nextSummonAt = this.animLockUntil + 150;
  }

  private die(): void {
    if (this.dead) return;
    this.dead = true;
    this.mode = "dead";
    (this.body as Phaser.Physics.Arcade.Body).enable = false;
    this.line.clear();
    this.bubble.setVisible(false);
    this.clearTint();
    this.anim("death", true);
    this.hooks.died();
  }

  // ------------------------------------------------------------ looks

  private face(angle: number): void {
    this.dir = dirFromVector(Math.cos(angle), Math.sin(angle)) ?? this.dir;
  }

  /** The sheet entry of an animation for the current facing. */
  private currentAnim(name: string) {
    const key = resolveBossAnim(this.def, name, this.dir);
    return key ? this.def.sprite.anims[key] : undefined;
  }

  /** Plays an animation for the current facing. once = restart it and hold it until it has finished. */
  private anim(name: string, once = false): void {
    const key = resolveBossAnim(this.def, name, this.dir);
    if (!key) return;
    const a = this.def.sprite.anims[key];
    if (once || this.playing !== name) this.castAt = this.clock.now;
    if (once && a) this.animLockUntil = this.clock.now + animMs(a);
    this.playing = name;
    this.anims.play(bossAnimId(this.def, key), !once);
  }
}
