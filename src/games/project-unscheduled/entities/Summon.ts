/**
 * A summon: a short-lived sprite that appears by a target (or runs to it), lands its hits
 * on the frames its sheet marks, and leaves. Clouds use the same class with no hits.
 * What each summon does is its entry in summons.ts.
 */
import * as Phaser from "phaser";
import type { Hittable } from "../combat/damage";
import { dirFromVector, type Dir8 } from "../directions";
import { snapDir4 } from "../directions";
import { eventsAt, summonAnimId, type SummonDef } from "../summons";

export interface SummonOpts {
  /** Who it goes for (null for a cloud). */
  target: Hittable | null;
  /** Hits to land before it leaves. */
  hits: number;
  /** Lands one hit; returns false when the target was already gone. */
  strike(target: Hittable, dirX: number, dirY: number): void;
  /** A fresh target when the first one is gone before every hit has landed. */
  retarget(x: number, y: number): Hittable | null;
  /** Where it starts from and returns to (the player), for summons that travel. */
  home(): { x: number; y: number };
  /** For clouds: how long the loop lasts, ms. */
  holdMs?: number;
  /** For clouds: keeps it on this point every frame. */
  follow?(): { x: number; y: number };
}

type Phase = "travel" | "intro" | "attack" | "outro" | "return" | "done";

export class Summon {
  readonly sprite: Phaser.GameObjects.Sprite;
  done = false;
  private phase: Phase;
  private step = 0;
  private hitsLeft: number;
  private target: Hittable | null;
  private dir: Dir8 = "S";
  private heldMs = 0;
  private current = "";

  constructor(private readonly scene: Phaser.Scene, private readonly def: SummonDef, x: number, y: number, private readonly opts: SummonOpts) {
    this.target = opts.target;
    this.hitsLeft = opts.hits;
    this.sprite = scene.add.sprite(x, y, def.key, 0).setOrigin(0.5, def.originY).setScale(def.scale).setDepth(y);
    this.sprite.on(Phaser.Animations.Events.ANIMATION_UPDATE, (_a: unknown, frame: Phaser.Animations.AnimationFrame) => this.onFrame(frame.index - 1));
    this.sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => this.onComplete());
    this.phase = def.travel ? "travel" : "intro";
    if (this.phase === "intro") this.enter("intro");
  }

  /** dtMs = played time since the last frame. */
  update(dtMs: number): void {
    if (this.done) return;
    const follow = this.opts.follow?.();
    if (follow) this.sprite.setPosition(follow.x, follow.y).setDepth(follow.y + 1);
    if (this.phase === "attack" && this.def.hitEvents.length === 0) {
      // A cloud: the loop holds for as long as its effect lasts.
      this.heldMs += dtMs;
      if (this.heldMs >= (this.opts.holdMs ?? 0)) this.enter("outro");
      return;
    }
    if (this.opts.holdMs && this.def.hitEvents.length > 0 && this.phase === "attack") {
      // A timed fighter (the Milk Monster): keep attacking until the hold runs out.
      this.heldMs += dtMs;
      if (this.heldMs >= this.opts.holdMs) {
        if (this.def.outro.length > 0) this.enter("outro");
        else this.finish();
        return;
      }
    }
    const travel = this.def.travel;
    if (!travel || (this.phase !== "travel" && this.phase !== "return")) return;
    const goal = this.phase === "travel" ? this.goal() : this.opts.home();
    if (!goal) {
      this.phase = "return";
      return;
    }
    const dx = goal.x - this.sprite.x, dy = goal.y - this.sprite.y;
    const dist = Math.hypot(dx, dy);
    const stepPx = (travel.speed * dtMs) / 1000;
    if (dist <= Math.max(stepPx, this.phase === "travel" ? this.def.standOff : 18)) {
      if (this.phase === "return") this.finish();
      else this.enter("attack");
      return;
    }
    this.sprite.setPosition(this.sprite.x + (dx / dist) * stepPx, this.sprite.y + (dy / dist) * stepPx).setDepth(this.sprite.y);
    this.dir = dirFromVector(dx, dy) ?? this.dir;
    this.play(`${travel.run}_${this.dir}`, true);
  }

  destroy(): void {
    this.done = true;
    this.sprite.destroy();
  }

  /** The living target's feet, picking a new one when the first is gone. */
  private goal(): { x: number; y: number } | null {
    if (!this.target?.active) this.target = this.opts.retarget(this.sprite.x, this.sprite.y);
    return this.target?.active ? { x: this.target.x, y: this.target.y } : null;
  }

  private enter(phase: "intro" | "attack" | "outro"): void {
    this.phase = phase;
    this.step = 0;
    this.next();
  }

  /** Plays the phase's next animation, or moves on to the next phase when it has none left. */
  private next(): void {
    const list = this.phase === "intro" ? this.def.intro : this.phase === "outro" ? this.def.outro : [this.def.attack];
    const name = list[this.step];
    if (name === undefined || (this.phase === "attack" && this.def.hitEvents.length > 0 && this.hitsLeft <= 0)) {
      if (this.phase === "intro") this.enter("attack");
      else if (this.phase === "attack") {
        if (this.def.outro.length > 0) this.enter("outro");
        else if (this.def.travel) this.phase = "return";
        else this.finish();
      } else this.finish();
      return;
    }
    this.face();
    this.play(this.def.directional ? `${name}_${snapDir4(this.dir)}` : name, false);
  }

  private onComplete(): void {
    if (this.done || this.phase === "travel" || this.phase === "return") return;
    if (this.phase === "attack") {
      // Another pass of the attack while hits remain and there is still something to hit.
      if (this.hitsLeft > 0 && !this.goal()) this.hitsLeft = 0;
      // A timed fighter refills its hits and keeps swinging until holdMs runs out.
      if (this.opts.holdMs && this.heldMs < this.opts.holdMs && this.goal()) {
        if (this.hitsLeft <= 0) this.hitsLeft = this.opts.hits;
        this.step = 0;
      } else this.step = this.hitsLeft > 0 ? 0 : 1;
    } else this.step += 1;
    this.next();
  }

  private onFrame(index: number): void {
    if (this.done || this.phase !== "attack" || this.hitsLeft <= 0) return;
    const events = eventsAt(this.def.anims[this.current], index);
    for (const name of events) {
      if (!this.def.hitEvents.includes(name) || this.hitsLeft <= 0) continue;
      this.hitsLeft -= 1;
      const t = this.goal();
      if (t && this.target) this.opts.strike(this.target, t.x - this.sprite.x, t.y - this.sprite.y);
    }
  }

  private face(): void {
    const t = this.target?.active ? this.target : null;
    if (t) this.dir = dirFromVector(t.x - this.sprite.x, t.y - this.sprite.y) ?? this.dir;
  }

  private play(name: string, ignoreIfPlaying: boolean): void {
    const base = name.replace(/_(S|SE|E|NE|N|NW|W|SW)$/, "");
    // Sheets drawn in fewer directions fall back: 8-way -> 4-way -> undirected.
    const key = [name, `${base}_${snapDir4(this.dir)}`, base].find((k) => this.def.anims[k]);
    if (!key) {
      this.onComplete();
      return;
    }
    this.current = key;
    this.sprite.play(summonAnimId(this.def, key), ignoreIfPlaying);
  }

  private finish(): void {
    if (this.done) return;
    this.done = true;
    this.phase = "done";
    this.scene.tweens.add({ targets: this.sprite, alpha: 0, duration: 120, onComplete: () => this.sprite.destroy() });
  }
}
