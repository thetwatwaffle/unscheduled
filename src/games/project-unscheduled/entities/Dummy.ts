/**
 * Practice target for trying weapons (only spawned with ?dev=1, in the start
 * room). It stands still, shows its health, drops a few coins and comes back.
 * It is not an enemy: it never attacks and rooms do not count it.
 */
import * as Phaser from "phaser";
import type { Clock } from "../clock";
import type { Hit, Hittable } from "../combat/damage";
import { CHARACTER_SCALE } from "../config";

const HP = 30;
const RESPAWN_MS = 2500;

export class Dummy extends Phaser.Physics.Arcade.Sprite implements Hittable {
  hp = HP;
  private stunnedUntil = 0;
  private readonly bar: Phaser.GameObjects.Graphics;
  private readonly home: { x: number; y: number };
  /** Called when it is knocked down, so the scene can drop loot. */
  onDefeated: (x: number, y: number) => void = () => undefined;

  constructor(scene: Phaser.Scene, x: number, y: number, texture: string, frame: number, originY: number, private readonly clock: Clock) {
    super(scene, x, y, texture, frame);
    this.home = { x, y };
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, originY).setScale(CHARACTER_SCALE).setTint(0xfbbf24);
    const bw = 40 / CHARACTER_SCALE, bh = 24 / CHARACTER_SCALE;
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(bw, bh).setOffset((this.width - bw) / 2, this.height * originY - bh);
    // Slides to a stop after being knocked back.
    body.setDrag(900, 900);
    this.bar = scene.add.graphics();
    this.redraw();
  }

  hitCircle(): { x: number; y: number; r: number } {
    return { x: this.x, y: this.y - this.displayHeight * 0.35, r: this.displayHeight * 0.22 };
  }

  takeHit(hit: Hit): boolean {
    if (!this.active) return false;
    this.hp -= hit.amount;
    this.setVelocity(hit.kx, hit.ky);
    if (hit.stunMs > 0) this.stunnedUntil = this.clock.now + hit.stunMs;
    this.setTintFill(0xffffff);
    this.scene.time.delayedCall(60, () => { if (this.active) this.setTint(0xfbbf24); });
    if (this.hp <= 0) this.defeat();
    return true;
  }

  override preUpdate(time: number, delta: number): void {
    super.preUpdate(time, delta);
    this.setDepth(this.y);
    this.setAngle(this.clock.now < this.stunnedUntil ? Math.sin(time / 40) * 8 : 0);
    this.redraw();
  }

  private defeat(): void {
    this.onDefeated(this.x, this.y);
    this.disableBody(true, true);
    this.bar.clear();
    this.clock.after(RESPAWN_MS, () => {
      if (!this.scene) return;
      this.hp = HP;
      this.enableBody(true, this.home.x, this.home.y, true, true);
      this.setTint(0xfbbf24);
    });
  }

  private redraw(): void {
    if (!this.active) return;
    const w = 48, x = this.x - w / 2, y = this.y - this.displayHeight * 0.8;
    this.bar.clear().setDepth(this.y + 1);
    this.bar.fillStyle(0x000000, 0.7).fillRect(x - 1, y - 1, w + 2, 7);
    this.bar.fillStyle(0xef4444, 1).fillRect(x, y, w * Phaser.Math.Clamp(this.hp / HP, 0, 1), 5);
  }
}
