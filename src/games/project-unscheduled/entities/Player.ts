/** The player sprite: movement, facing, animations and skill timing. */
import * as Phaser from "phaser";
import { playKey, previewFrame, type AnimName, type CharacterDef } from "../characters";
import { CHARACTER_SCALE, PLAYER_ACCEL, SPEED_SCALE } from "../config";
import { dirFromVector, dirVector, type Dir8 } from "../directions";

/** Dash speed as a multiple of normal speed (Shadow Dash). */
const DASH_SPEED_MULT = 3.4;

export class Player extends Phaser.Physics.Arcade.Sprite {
  readonly def: CharacterDef;
  /** Last facing; kept while standing still. */
  dir: Dir8 = "S";
  /** Top speed for this run, in world pixels per second. */
  speed = 0;
  /** While true the player ignores input (game over). */
  frozen = false;
  /** Speed multiplier from status effects (a chill). */
  slow = 1;
  private skillActiveUntil = 0;
  private skillReadyAt = 0;
  private boostUntil = 0;
  private dash = { x: 0, y: 0 };
  /** A one-shot animation (hit) that must finish before run/idle resume. */
  private lockedAnimUntil = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, def: CharacterDef) {
    super(scene, x, y, def.sheet.key, 0);
    this.def = def;
    this.setSpeedStat(def.stats.speed);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    // Origin = the feet, so depth sorting and wall collisions use where the character stands.
    this.setOrigin(0.5, def.sheet.originY).setScale(CHARACTER_SCALE);
    // Small collision box around the feet (sizes are in unscaled frame pixels).
    const bw = 28 / CHARACTER_SCALE;
    const bh = 16 / CHARACTER_SCALE;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(bw, bh);
    body.setOffset((def.sheet.frameWidth - bw) / 2, def.sheet.frameHeight * def.sheet.originY - bh);
    this.playAnim("idle");
  }

  /** Sets top speed from a character/run "speed" stat. */
  setSpeedStat(stat: number): void {
    this.speed = stat * SPEED_SCALE;
  }

  isSkillActive(now: number): boolean {
    return now < this.skillActiveUntil;
  }

  /** Milliseconds until the skill can be used again (0 = ready). */
  skillCooldownLeft(now: number): number {
    return Math.max(0, this.skillReadyAt - now);
  }

  /** Starts the skill if it is off cooldown. Returns true when it started. */
  tryUseSkill(now: number, inputX: number, inputY: number): boolean {
    if (this.frozen || now < this.skillReadyAt) return false;
    const { skill } = this.def;
    this.skillActiveUntil = now + skill.durationMs;
    this.skillReadyAt = now + skill.cooldownMs;
    this.boostUntil = now + (skill.boostMs ?? skill.durationMs);
    if (skill.id === "shadow_dash") {
      // Dash where the player is pushing, or where they face when standing still.
      const len = Math.hypot(inputX, inputY);
      this.dash = len > 0 ? { x: inputX / len, y: inputY / len } : dirVector(this.dir);
    }
    return true;
  }

  /** Plays the hit animation once, then run/idle take over again. */
  playHit(now: number): void {
    const anim = this.def.anims.hit;
    const frames = typeof anim.frames === "number" ? anim.frames : anim.frames.default;
    this.lockedAnimUntil = now + (frames / anim.fps) * 1000;
    this.playAnim("hit", true);
  }

  /** Ends the run pose: stop and look dizzy. */
  knockOut(): void {
    this.frozen = true;
    this.setVelocity(0, 0);
    this.playAnim("dizzy", true);
  }

  /** faceAngle: while shooting, the character looks where it aims instead of where it walks. */
  step(now: number, deltaMs: number, inputX: number, inputY: number, faceAngle?: number): void {
    this.setDepth(this.y);
    if (this.frozen) {
      this.setVelocity(0, 0);
      return;
    }
    const len = Math.hypot(inputX, inputY);
    const moving = len > 0;
    const nx = moving ? inputX / len : 0;
    const ny = moving ? inputY / len : 0;
    const body = this.body as Phaser.Physics.Arcade.Body;
    const active = this.isSkillActive(now);

    if (active && this.def.skill.id === "shadow_dash") {
      body.setVelocity(this.dash.x * this.speed * DASH_SPEED_MULT, this.dash.y * this.speed * DASH_SPEED_MULT);
      this.dir = dirFromVector(this.dash.x, this.dash.y) ?? this.dir;
    } else {
      // Ease toward the wanted velocity for smooth starts and stops.
      const t = Math.min(1, (PLAYER_ACCEL * deltaMs) / 1000);
      body.setVelocity(
        body.velocity.x + (nx * this.speed * this.slow - body.velocity.x) * t,
        body.velocity.y + (ny * this.speed * this.slow - body.velocity.y) * t,
      );
      if (faceAngle !== undefined) this.dir = dirFromVector(Math.cos(faceAngle), Math.sin(faceAngle)) ?? this.dir;
      else if (moving) this.dir = dirFromVector(nx, ny) ?? this.dir;
    }

    if (now < this.lockedAnimUntil) return;
    this.playAnim(active && now < this.boostUntil ? "boost" : moving ? "run" : "idle");
  }

  private playAnim(anim: AnimName, restart = false): void {
    const key = playKey(this.def, anim, this.dir);
    if (key && this.scene.anims.exists(key)) {
      this.anims.play(key, !restart);
      return;
    }
    // No such animation on this sheet: hold the standing frame instead of freezing mid-stride.
    this.anims.stop();
    this.setFrame(previewFrame(this.def), false, false);
  }
}
