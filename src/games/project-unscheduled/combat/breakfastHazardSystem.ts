/** Live Breakfast Kitchen hazards: props, timers, floor patches, toast shots and cream rockets. */
import * as Phaser from "phaser";
import {
  BreakfastHazardSim,
  isBreakfastHazard,
  wafflePhaseAt,
  type HazardEvent,
} from "../breakfastHazards";
import type { Clock } from "../clock";
import { TILE } from "../config";
import { Cell, type Dungeon } from "../dungeon/generator";
import { hazardDrawSize } from "../dungeon/hazardPaint";
import type { Prop, PropSystem } from "../dungeon/props";
import { reducedMotion } from "../fx";
import { HAZARD_ANIM_MS, HAZARD_ATLAS_KEY, hazardAnimFrame, hazardFrame, hazardIdleFrame } from "../hazardAtlas";
import type { DamageSystem } from "./damage";
import { getStatus } from "./status";

interface LiveHazard {
  id: string;
  prop: Prop;
  sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
  blastStarted: number;
}

export class BreakfastHazardSystem {
  readonly sim: BreakfastHazardSim;
  private readonly live = new Map<string, LiveHazard>();
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly shots: Phaser.GameObjects.Rectangle[] = [];
  private lastNow = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dungeon: Dungeon,
    private readonly props: PropSystem,
    private readonly damage: DamageSystem,
    private readonly clock: Clock,
    private readonly hurtPlayer: (amount: number) => void,
    private readonly player: () => Phaser.Physics.Arcade.Sprite,
  ) {
    this.sim = new BreakfastHazardSim((x, y) => this.wallAt(x, y));
    this.fx = scene.add.graphics().setDepth(-5.5);
    this.props.onHazardHit = (prop) => this.hitProp(prop);
    for (const prop of props.props) {
      if (!isBreakfastHazard(prop.spawn.name)) continue;
      const cx = prop.spawn.x * TILE + TILE / 2;
      const cy = (prop.spawn.y + 1) * TILE - 8;
      const body = this.sim.addHazard(prop.spawn.name, cx, cy, `${prop.spawn.x},${prop.spawn.y}`);
      this.live.set(body.id, { id: body.id, prop, sprite: prop.image, blastStarted: -1 });
    }
  }

  hitProp(prop: Prop): boolean {
    if (!isBreakfastHazard(prop.spawn.name)) return false;
    const id = `${prop.spawn.x},${prop.spawn.y}`;
    this.apply(this.sim.hit(id, "bullet"));
    prop.image.setTint(0xfff4d0);
    this.scene.tweens.add({ targets: prop.image, alpha: 0.45, duration: 60, yoyo: true, onComplete: () => prop.image.setAlpha(1) });
    this.syncSprites();
    return true;
  }

  noteShot(x: number, y: number, fire = false): void {
    this.apply(this.sim.bulletAt(x, y, fire ? "fire" : "bullet"));
  }

  noteBlast(x: number, y: number, radius: number): void {
    this.apply(this.sim.blastAt(x, y, radius));
  }

  update(projectiles: { x: number; y: number; active: boolean }[] = []): void {
    const now = this.clock.now;
    const dt = Math.max(0, now - this.lastNow);
    this.lastNow = now;
    const player = this.player();
    this.sim.actors.splice(0, this.sim.actors.length, ...this.sim.actors.filter((a) => a.id === "player"));
    this.syncActor("player", "player", player.x, player.y);
    this.damage.targets().forEach((t, i) => this.syncActor(`e${i}`, "enemy", t.x, t.y));
    for (const shot of projectiles) {
      if (shot.active) this.noteShot(shot.x, shot.y);
    }
    this.apply(this.sim.tick(dt));
    this.slowUnits();
    this.syncSprites();
    this.paint(now);
    this.applyPlayerSlow(player);
  }

  private slowUnits(): void {
    const maple = getStatus("maple");
    const foam = getStatus("foam");
    for (const actor of this.sim.actors) {
      if (actor.team !== "enemy" || actor.slow >= 1) continue;
      const onMaple = this.sim.patches.some((p) => p.kind === "maple" && Math.hypot(p.x - actor.x, p.y - actor.y) <= p.r);
      const status = onMaple ? maple : foam;
      const target = this.damage.targets().find((t) => Math.hypot(t.x - actor.x, t.y - actor.y) < 8);
      if (status && target) this.damage.applyStatus(target, status);
    }
  }

  private syncActor(id: string, team: "player" | "enemy", x: number, y: number): void {
    const existing = this.sim.actors.find((a) => a.id === id);
    if (existing) {
      existing.x = x;
      existing.y = y;
      return;
    }
    this.sim.addActor({ id, team, x, y });
  }

  private apply(events: HazardEvent[]): void {
    for (const event of events) {
      switch (event.kind) {
        case "telegraph": {
          const live = this.live.get(event.id);
          if (!live) break;
          live.sprite.setTint(0xfff1c2);
          this.scene.tweens.add({ targets: live.sprite, x: live.sprite.x + 3, duration: 40, yoyo: true, repeat: 4 });
          break;
        }
        case "blast": {
          this.damage.blast(event.x, event.y, event.radius, event.enemyDamage);
          const player = this.player();
          if (Phaser.Math.Distance.Between(event.x, event.y, player.x, player.y) <= event.radius) this.hurtPlayer(event.playerDamage);
          for (const p of this.props.breakablesNear(event.x, event.y, event.radius)) {
            if (!isBreakfastHazard(p.spawn.name)) this.props.damage(p, 99);
          }
          const ring = this.scene.add.circle(event.x, event.y, 10, 0xffb03a, 0.7).setDepth(1e6);
          this.scene.tweens.add({ targets: ring, radius: event.radius, alpha: 0, duration: 260, onComplete: () => ring.destroy() });
          break;
        }
        case "steam": {
          this.damage.blast(event.x, event.y, event.radius, event.damage, event.knockback);
          const player = this.player();
          const dist = Phaser.Math.Distance.Between(event.x, event.y, player.x, player.y);
          if (dist <= event.radius) {
            this.hurtPlayer(event.damage);
            const body = player.body;
            if (body && "velocity" in body) {
              const arcade = body as Phaser.Physics.Arcade.Body;
              const len = dist || 1;
              arcade.velocity.x += ((player.x - event.x) / len) * event.knockback;
              arcade.velocity.y += ((player.y - event.y) / len) * event.knockback;
            }
          }
          for (const t of this.damage.targets()) {
            const burn = getStatus("burning");
            if (burn && Phaser.Math.Distance.Between(event.x, event.y, t.x, t.y) <= event.radius) this.damage.applyStatus(t, burn);
          }
          break;
        }
        case "patch":
        case "ignite":
        case "foam":
        case "toast":
        case "rocket":
          break;
        case "sear": {
          if (event.actorId === "player") this.hurtPlayer(event.damage);
          else {
            const actor = this.sim.actors.find((a) => a.id === event.actorId);
            const target = actor ? this.damage.targets().find((t) => Math.hypot(t.x - actor.x, t.y - actor.y) < 8) : undefined;
            if (target) this.damage.strike(target, event.damage, 0, -1, 40, false);
          }
          break;
        }
        default: {
          const never: never = event;
          void never;
        }
      }
    }
  }

  private syncSprites(): void {
    for (const body of this.sim.hazards) {
      const live = this.live.get(body.id);
      if (!live) continue;
      if (body.phase === "spent") {
        live.prop.body?.destroy();
        live.prop.body = null;
        if (live.blastStarted < 0) live.blastStarted = this.clock.now;
        const elapsed = this.clock.now - live.blastStarted;
        const frameName = hazardAnimFrame(body.name, elapsed);
        if (frameName && elapsed < HAZARD_ANIM_MS) {
          this.showHazardFrame(live, body.name, frameName, body.x, body.y);
          continue;
        }
        live.sprite.setVisible(false);
        continue;
      }
      if (body.rocketUntil > this.sim.now) {
        live.sprite.setPosition(body.x - live.sprite.displayWidth / 2, body.y + 8);
        live.sprite.setDepth(body.y + TILE);
        live.prop.body?.destroy();
        live.prop.body = null;
      }
      if (body.name === "waffle_griddle_trap") {
        const phase = wafflePhaseAt(this.clock.now);
        live.sprite.setTint(phase === "active" ? 0xffb060 : phase === "warn" ? 0xffd08a : 0xffffff);
      }
    }
    this.syncToastSprites();
  }

  private showHazardFrame(live: LiveHazard, name: string, frameName: string, x: number, y: number): void {
    const frame = hazardFrame(frameName) ?? hazardFrame(hazardIdleFrame(name));
    if (!frame || !this.scene.textures.exists(HAZARD_ATLAS_KEY)) return;
    const size = hazardDrawSize(name, frame);
    live.sprite.setTexture(HAZARD_ATLAS_KEY, frameName);
    live.sprite.setDisplaySize(size.w, size.h);
    live.sprite.setOrigin(0.5, 1);
    live.sprite.setPosition(x, y + 8);
    live.sprite.setDepth(y + TILE);
    live.sprite.setVisible(true);
  }

  private syncToastSprites(): void {
    while (this.shots.length < this.sim.shots.length) {
      this.shots.push(this.scene.add.rectangle(0, 0, 12, 8, 0xe8b86a).setStrokeStyle(2, 0x6a3410).setDepth(1e5));
    }
    this.shots.forEach((sprite, i) => {
      const shot = this.sim.shots[i];
      if (!shot) {
        sprite.setVisible(false);
        return;
      }
      sprite.setVisible(true).setPosition(shot.x, shot.y);
    });
  }

  private paint(now: number): void {
    this.fx.clear();
    if (reducedMotion()) {
      for (const patch of this.sim.patches) this.stampPatch(patch.kind, patch.x, patch.y, patch.r, now);
      return;
    }
    for (const body of this.sim.hazards) {
      if (body.phase === "spent") continue;
      if (body.name === "espresso_tank" && body.phase === "telegraph") {
        this.fx.fillStyle(0xe8eef4, 0.35);
        this.fx.fillEllipse(body.x, body.y - 28 - ((now / 6) % 18), 10, 16);
      }
    }
    for (const patch of this.sim.patches) this.stampPatch(patch.kind, patch.x, patch.y, patch.r, now);
  }

  private stampPatch(kind: "maple" | "grease" | "fire" | "foam" | "steam", x: number, y: number, r: number, now: number): void {
    const color = kind === "maple" ? 0xc46e18 : kind === "grease" ? 0xd6a830 : kind === "fire" ? 0xff5a18 : kind === "foam" ? 0xf4f6fa : 0xe8eef4;
    this.fx.fillStyle(color, kind === "steam" ? 0.28 : 0.62);
    this.fx.fillEllipse(x, y, r * 2, r * 1.25);
    if (kind === "steam" || kind === "foam") {
      this.fx.fillStyle(0xffffff, 0.35);
      this.fx.fillEllipse(x - 8, y - 10 - Math.sin(now / 120) * 4, 16, 12);
    }
  }

  private applyPlayerSlow(player: { x: number; y: number }): void {
    void player;
  }

  playerSlow(): number {
    return this.sim.actors.find((a) => a.id === "player")?.slow ?? 1;
  }

  playerPatchStatus(): "maple" | "foam" | null {
    const actor = this.sim.actors.find((a) => a.id === "player");
    if (!actor || actor.slow >= 1) return null;
    const onMaple = this.sim.patches.some((p) => p.kind === "maple" && Math.hypot(p.x - actor.x, p.y - actor.y) <= p.r);
    return onMaple ? "maple" : "foam";
  }

  private wallAt(x: number, y: number): boolean {
    const tx = Math.floor(x / TILE);
    const ty = Math.floor(y / TILE);
    return this.dungeon.cells[ty]?.[tx] !== Cell.Floor;
  }
}

