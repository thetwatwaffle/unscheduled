/**
 * The enemy combat effects atlas (spawn ring and burst, alert, sniper glint, shockwave, dust,
 * shield and hit sparks, death poof, explosion). Origins and blend modes come from the atlas JSON.
 */
import * as Phaser from "phaser";

export const ENEMY_FX_ATLAS = "enemy.fx";
export const enemyFxAnim = (name: string): string => `efx:${name}`;
export type EnemyFxName = "spawn_ring" | "spawn_burst" | "telegraph_alert" | "sniper_glint" | "brute_shockwave" | "k9_dust" | "shield_spark" | "hit_spark" | "death_poof" | "explosion_burst";

interface Info { fps: number; loop: boolean; origin?: { x: number; y: number }; blendMode?: string }
interface Meta { animations?: Record<string, string[]>; animationInfo?: Record<string, Info> }

/** Call once at boot: registers every animation in the atlas JSON. */
export function createEnemyFxAnims(scene: Phaser.Scene): void {
  if (!scene.textures.exists(ENEMY_FX_ATLAS)) return;
  const meta = scene.textures.get(ENEMY_FX_ATLAS).customData as Meta;
  for (const [name, frames] of Object.entries(meta.animations ?? {})) {
    const key = enemyFxAnim(name);
    if (scene.anims.exists(key)) continue;
    const info = meta.animationInfo?.[name];
    scene.anims.create({ key, frames: frames.map((frame) => ({ key: ENEMY_FX_ATLAS, frame })), frameRate: info?.fps ?? 14, repeat: info?.loop ? -1 : 0 });
  }
}

export interface FxOpts { rotation?: number; scale?: number; depth?: number; flipX?: boolean }

export class EnemyFx {
  private readonly pool: Phaser.GameObjects.Group;
  private readonly info: Record<string, Info>;
  /** False when the atlas did not load: callers then draw their own stand-in. */
  readonly ready: boolean;

  constructor(private readonly scene: Phaser.Scene) {
    this.ready = scene.textures.exists(ENEMY_FX_ATLAS);
    this.info = this.ready ? ((scene.textures.get(ENEMY_FX_ATLAS).customData as Meta).animationInfo ?? {}) : {};
    this.pool = scene.add.group({ classType: Phaser.GameObjects.Sprite, maxSize: 70 });
  }

  /** Plays an effect once (a looping one keeps going until the returned sprite is handed to stop()). */
  play(name: EnemyFxName, x: number, y: number, opts: FxOpts = {}): Phaser.GameObjects.Sprite | null {
    if (!this.ready) return null;
    const s = this.pool.get(x, y, ENEMY_FX_ATLAS) as Phaser.GameObjects.Sprite | null;
    if (!s) return null;
    const info = this.info[name];
    s.removeAllListeners(Phaser.Animations.Events.ANIMATION_COMPLETE);
    s.setActive(true).setVisible(true).setPosition(x, y).setAlpha(1).setRotation(opts.rotation ?? 0).setScale(opts.scale ?? 0.6).setFlipX(opts.flipX ?? false)
      .setDepth(opts.depth ?? 1e6).setBlendMode(info?.blendMode === "ADD" ? Phaser.BlendModes.ADD : Phaser.BlendModes.NORMAL);
    s.play(enemyFxAnim(name));
    // Atlas frames carry their own pivot, so the origin is set after the frame is.
    s.setOrigin(info?.origin?.x ?? 0.5, info?.origin?.y ?? 0.5);
    if (!info?.loop) s.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.stop(s));
    return s;
  }

  stop(s: Phaser.GameObjects.Sprite | null): void {
    if (!s) return;
    s.anims.stop();
    this.pool.killAndHide(s);
  }
}
