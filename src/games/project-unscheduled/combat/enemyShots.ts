/** Enemy bullets: a pool of red/orange shots that stop at walls and props and hurt the player. */
import * as Phaser from "phaser";
import { ITEMS_ATLAS } from "../assetManifest";
import type { Clock } from "../clock";
import { BULLET_HEIGHT, ITEM_SCALE } from "../config";
import type { PropSystem } from "../dungeon/props";
import type { DamageSystem } from "./damage";
import type { NeonFx } from "./neonFx";
import { distToSegment, inArc } from "./rules";

/** Enemy bullets are tinted so they never look like the player's. */
const ENEMY_TINT = 0xff6a3d;
const MAX_LIFE_MS = 6000;
/** A projectile id that is not in the items atlas: a drawn sheet of paper (the boss's Red Tape). */
export const PAPER_SHOT = "paper";
const PAPER_TEXTURE = "pu.shot.paper";

class Shot extends Phaser.Physics.Arcade.Sprite {
  damage = 1;
  bornAt = 0;
  /** How long it lives; a harmless shot (damage 0) fades out over this time. */
  lifeMs = MAX_LIFE_MS;
  /** Where it was at the end of the last frame. */
  lastX = 0;
  lastY = 0;
  /** Fired by a confused enemy: it hurts enemies (other than the one who fired it), not the player. */
  turned = false;
  owner: unknown = null;
}

/** A turned bullet hits enemies this much harder than it would hit the player. */
const TURNED_MULT = 3;

export class EnemyShots {
  readonly group: Phaser.Physics.Arcade.Group;
  /** Something else that stops enemy bullets (the Cheese Wall). Tested at ground level. */
  extraBlocker: (x: number, y: number) => boolean;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly blocked: (x: number, y: number) => boolean,
    private readonly props: PropSystem,
    private readonly fx: DamageSystem,
    private readonly clock: Clock,
    private readonly neon: NeonFx | null = null,
  ) {
    this.extraBlocker = () => false;
    this.group = scene.physics.add.group({ classType: Shot, maxSize: 200, allowGravity: false });
    if (!scene.textures.exists(PAPER_TEXTURE)) {
      // Same 64px cell as the atlas projectiles, so the hit circle below fits both.
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      g.fillStyle(0x94a3b8).fillRect(9, 16, 46, 32);
      g.fillStyle(0xffffff).fillRect(11, 18, 42, 28);
      g.fillStyle(0x64748b).fillRect(16, 24, 30, 3).fillRect(16, 31, 30, 3).fillRect(16, 38, 20, 3);
      g.generateTexture(PAPER_TEXTURE, 64, 64);
      g.destroy();
    }
  }

  /** frame = a projectile frame id from the items atlas (proj/...), or PAPER_SHOT. speed is world pixels per second. */
  fire(x: number, y: number, angle: number, frame: string, speed: number, damage: number, tint: number = ENEMY_TINT, lifeMs: number = MAX_LIFE_MS, turnedBy: unknown = null): void {
    const paper = frame === PAPER_SHOT;
    const s = this.group.get(x, y, paper ? PAPER_TEXTURE : ITEMS_ATLAS, paper ? undefined : frame) as Shot | null;
    if (!s) return;
    s.damage = damage;
    s.turned = turnedBy !== null;
    s.owner = turnedBy;
    s.bornAt = this.clock.now;
    s.lifeMs = lifeMs;
    s.lastX = x;
    s.lastY = y;
    s.enableBody(true, x, y, true, true);
    if (paper) s.setTexture(PAPER_TEXTURE);
    else s.setTexture(ITEMS_ATLAS, frame);
    s.setScale(ITEM_SCALE * 1.45).setRotation(angle).setTint(s.turned ? 0x86efac : tint).setAlpha(1);
    (s.body as Phaser.Physics.Arcade.Body).setCircle(8, 24, 24);
    s.setVelocity(Math.cos(angle) * speed, Math.sin(angle) * speed);
  }

  /** target = the player's body (a circle at bullet height). */
  update(now: number, target: { x: number; y: number; r: number }, onHitPlayer: (damage: number) => void): void {
    for (const child of this.group.getChildren()) {
      const s = child as Shot;
      if (!s.active) continue;
      s.setDepth(s.y + BULLET_HEIGHT);
      this.neon?.shotHalo(s.x, s.y, s.turned ? 0x86efac : 0xff6a3d, 30);
      this.neon?.trail(s.x, s.y, s.turned ? 0x86efac : 0xff6a3d);
      // Walls are tested at ground level under the bullet; props where they are drawn.
      const prop = this.props.bulletBlockerAt(s.x, s.y) ?? this.props.hazardAt(s.x, s.y);
      const age = now - s.bornAt;
      // A harmless shot (the boss's death burst) just fades away.
      if (s.damage <= 0) s.setAlpha(Math.max(0, 1 - age / s.lifeMs));
      if (prop || this.blocked(s.x, s.y + BULLET_HEIGHT) || this.extraBlocker(s.x, s.y + BULLET_HEIGHT) || age > s.lifeMs) {
        if (prop && s.damage > 0) this.props.damage(prop, 1);
        this.kill(s, s.damage > 0);
      } else if (s.turned) {
        const foe = this.fx.targets().find((t) => t !== s.owner && distToSegment(t.hitCircle(), { x: s.lastX, y: s.lastY }, s) <= t.hitCircle().r + 6);
        if (foe) {
          this.fx.strike(foe, s.damage * TURNED_MULT, s.x - s.lastX, s.y - s.lastY, 120, false);
          this.kill(s, false);
        }
      } else if (s.damage > 0 && distToSegment(target, { x: s.lastX, y: s.lastY }, s) <= target.r + 6) {
        // Tested along the whole path flown this frame, so a fast shot cannot skip over the player.
        onHitPlayer(s.damage);
        this.kill(s);
      }
      s.lastX = s.x;
      s.lastY = s.y;
    }
  }

  /** A melee swing destroys every enemy bullet inside its arc. */
  clearArc(origin: { x: number; y: number }, aim: number, reach: number, arcDeg: number): void {
    for (const child of this.group.getChildren()) {
      const s = child as Shot;
      if (s.active && inArc(origin, aim, s, reach, arcDeg, 8)) this.kill(s);
    }
  }

  /** Destroys every bullet within a circle (the revive burst). */
  clearNear(x: number, y: number, radius: number): void {
    for (const child of this.group.getChildren()) {
      const s = child as Shot;
      if (s.active && Phaser.Math.Distance.Between(x, y, s.x, s.y) <= radius) this.kill(s);
    }
  }

  /** Removes every bullet (the boss's death). */
  clearAll(): void {
    for (const child of this.group.getChildren()) if ((child as Shot).active) this.kill(child as Shot, false);
  }

  private kill(s: Shot, spark = true): void {
    if (spark) this.fx.fx("fx/hit_spark", s.x, s.y);
    s.disableBody(true, true);
  }
}
