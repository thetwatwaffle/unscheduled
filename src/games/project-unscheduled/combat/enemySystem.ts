/**
 * Runs every enemy: spawning, calling each one's behavior preset, the helpers
 * a behavior can use (path, sight, fire, summon...), contact damage and drops.
 */
import * as Phaser from "phaser";
import { getBehavior } from "../behaviors";
import type { Clock } from "../clock";
import { buildFlowField, flowStep, type FlowField } from "../behaviors/pathing";
import type { Agent, BehaviorCtx } from "../behaviors/types";
import { BULLET_HEIGHT, TILE } from "../config";
import { isWalkable, type Dungeon, type Room } from "../dungeon/generator";
import type { PropSystem } from "../dungeon/props";
import type { DungeonMap } from "../dungeon/tilemap";
import { getEnemy } from "../enemies";
import { Enemy, SPAWN_MS } from "../entities/Enemy";
import { reducedMotion } from "../fx";
import type { DamageSystem } from "./damage";
import { EnemyFx } from "./enemyFx";
import { EnemyShots } from "./enemyShots";
import type { NeonFx } from "./neonFx";
import { rollDrops, type DropRoll } from "./loot";
import { hasLineOfSight, rayDistance, shotAngles, type Rng } from "./rules";
import { blip, sfx } from "./sound";

/** Gap between the shots of a burst. */
const BURST_GAP_MS = 110;
/** Touching distance for contact damage, feet to feet. */
const CONTACT_RADIUS = 36;

export interface EnemySystemHooks {
  /** The player's feet. */
  player(): { x: number; y: number };
  damagePlayer(amount: number): void;
  /** Loot to put on the floor where an enemy died. */
  drop(x: number, y: number, loot: DropRoll): void;
  levelId: number;
  /** True while the player cannot be targeted (a smoke cloud): enemies lose their target and wander. */
  playerHidden?(): boolean;
}

export class EnemySystem {
  readonly shots: EnemyShots;
  /** The enemy combat effects (spawn, alert, glint, shockwave, dust, sparks, death). */
  readonly efx: EnemyFx;
  /** Called after an enemy dies. */
  onDeath: (enemy: Enemy) => void = () => undefined;
  /** Called as an enemy's shot leaves its muzzle (flash and sound). */
  onShot: (enemy: Enemy, x: number, y: number, angle: number) => void = (_e, x, y, angle) => {
    // Enemy muzzle flash (the loot-box fire flash, anchored on the muzzle) and a small pop.
    this.damage.fx("fx/muzzle_flash_fire", x, y, angle, 0.34);
    blip(this.scene, 520, 30, 0.02);
  };
  private readonly ctx: BehaviorCtx;
  private readonly lasers: Phaser.GameObjects.Graphics;
  private readonly fields = new Map<number, { key: string; field: FlowField }>();
  private propCells = new Set<string>();
  private propCount = -1;
  /** True while the enemy being run is chasing something other than the player (an ally, a wander point). */
  private offTarget = false;
  /** True while the enemy being run has nothing it can see (the player is hidden). */
  private blind = false;

  constructor(
    private readonly scene: Phaser.Scene,
    /** The scene's enemy group (also what the player's weapons hit). */
    readonly group: Phaser.Physics.Arcade.Group,
    private readonly dungeon: Dungeon,
    private readonly map: DungeonMap,
    private readonly props: PropSystem,
    private readonly damage: DamageSystem,
    private readonly hooks: EnemySystemHooks,
    private readonly clock: Clock,
    private readonly rng: Rng = Math.random,
    private readonly neon: NeonFx | null = null,
  ) {
    this.shots = new EnemyShots(scene, map.blocksBullets, props, damage, clock, neon);
    this.efx = new EnemyFx(scene);
    this.lasers = scene.add.graphics().setDepth(1e6);
    scene.physics.add.collider(group, map.ground);
    scene.physics.add.collider(group, props.solids);
    scene.physics.add.collider(group, group);
    this.ctx = this.makeCtx();
  }

  /** Puts an enemy on the map with a smoke puff. Returns null for an unknown id. */
  spawn(id: string, x: number, y: number, roomId: number): Enemy | null {
    const def = getEnemy(id);
    if (!def) return null;
    const enemy = new Enemy(this.scene, x, y, def, roomId, {
      blocked: (bx, by) => { if (!this.efx.play("shield_spark", bx, by, { scale: 0.7 })) this.damage.fx("fx/hit_spark", bx, by); },
      died: (e) => this.died(e),
    }, this.clock);
    this.group.add(enemy);
    // Turrets and other immovable enemies are never shoved by the others.
    if (def.knockbackResist >= 1 || def.speed === 0) (enemy.body as Phaser.Physics.Arcade.Body).setImmovable(true);
    // A warning ring on the ground while it arrives, then a burst as it lands.
    const ring = this.efx.play("spawn_ring", x, y, { depth: -3, scale: 0.75 });
    if (ring) this.clock.after(SPAWN_MS, () => {
      this.efx.stop(ring);
      if (enemy.active && !enemy.dead) this.efx.play("spawn_burst", enemy.x, enemy.y, { depth: enemy.y + 1, scale: 0.8 });
    });
    else this.puff(x, y - 24);
    return enemy;
  }

  alive(): Enemy[] {
    return (this.group.getChildren() as Enemy[]).filter((e) => e.active && !e.dead);
  }

  aliveIn(roomId: number): number {
    return this.alive().filter((e) => e.roomId === roomId).length;
  }

  /** Open floor cells of a room (no water, no solid prop), in tile coordinates. */
  freeCells(room: Room): { x: number; y: number }[] {
    this.refreshPropCells();
    const out: { x: number; y: number }[] = [];
    for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (!this.cellBlocked(x, y)) out.push({ x, y });
    return out;
  }

  update(now: number, deltaMs: number): void {
    const dt = deltaMs / 1000;
    const player = this.hooks.player();
    this.ctx.now = now;
    this.ctx.player = player;
    this.lasers.clear();
    this.refreshPropCells();
    const hidden = this.hooks.playerHidden?.() ?? false;
    const everyone = this.alive();
    for (const e of everyone) {
      if (e.canAct(now)) {
        // A confused enemy goes for its nearest ally; with the player hidden (or no ally) it just wanders.
        const ally = e.confused ? this.nearestAlly(e, everyone) : null;
        const lost = ally === null && (hidden || e.confused);
        this.offTarget = ally !== null || lost;
        this.blind = lost;
        this.ctx.player = ally ?? (lost ? this.wanderPoint(e, now) : player);
        getBehavior(e.def.behavior)?.(e, this.ctx, dt);
        this.behaviorFx(e, now);
        if (!this.offTarget && !e.dead && e.def.contactDamage > 0 && Phaser.Math.Distance.Between(e.x, e.y, player.x, player.y) <= CONTACT_RADIUS) {
          this.hooks.damagePlayer(e.def.contactDamage);
        }
      }
      e.tick(now);
    }
    this.offTarget = false;
    this.blind = false;
    this.ctx.player = player;
    this.shots.update(now, { x: player.x, y: player.y - BULLET_HEIGHT, r: 20 }, (damage) => this.hooks.damagePlayer(damage));
  }

  private nearestAlly(e: Enemy, all: Enemy[]): { x: number; y: number } | null {
    let best: Enemy | null = null, bestDist = Infinity;
    for (const o of all) {
      if (o === e || o.roomId !== e.roomId) continue;
      const d = Math.hypot(o.x - e.x, o.y - e.y);
      if (d < bestDist) { best = o; bestDist = d; }
    }
    return best;
  }

  /** Somewhere in its room to amble to; a new spot every couple of seconds. */
  private wanderPoint(e: Enemy, now: number): { x: number; y: number } {
    if (now >= (e.mem["wanderUntil"] ?? 0) || e.mem["wanderX"] === undefined) {
      const room = this.dungeon.rooms[e.roomId];
      const cells = room ? this.freeCells(room) : [];
      const cell = cells[Math.floor(this.rng() * cells.length)];
      e.mem["wanderX"] = cell ? (cell.x + 0.5) * TILE : e.x;
      e.mem["wanderY"] = cell ? (cell.y + 0.5) * TILE : e.y;
      e.mem["wanderUntil"] = now + 1500 + this.rng() * 1500;
    }
    return { x: e.mem["wanderX"] ?? e.x, y: e.mem["wanderY"] ?? e.y };
  }

  /** Effects tied to what an enemy is doing: an alert as a wind-up starts, a shockwave as a charge leaves, dust behind runners. */
  private behaviorFx(e: Enemy, now: number): void {
    if (e.dead) return;
    const m = e.mem;
    const head = e.hitCircle();
    if (e.warn && !m["fxWarn"]) {
      this.efx.play("telegraph_alert", e.x, head.y - head.r - 4, { scale: 0.7 });
      this.neon?.alert(e.x, head.y - head.r);
    }
    m["fxWarn"] = e.warn ? 1 : 0;
    const dashing = e.def.behavior === "charger" && m.phase === 2;
    if (dashing && !m["fxDash"]) this.efx.play("brute_shockwave", e.x, e.y - 30, { rotation: Math.atan2(m.dirY ?? 0, m.dirX ?? 1), scale: 0.9 });
    m["fxDash"] = dashing ? 1 : 0;
    const body = e.body as Phaser.Physics.Arcade.Body;
    const runner = e.def.behavior === "chaser" || e.def.behavior === "kamikaze" || dashing;
    if (runner && !reducedMotion() && now >= (m["fxDust"] ?? 0) && body.velocity.length() > 120) {
      m["fxDust"] = now + 240;
      this.efx.play("k9_dust", e.x, e.y, { flipX: body.velocity.x < 0, depth: e.y - 1, scale: 0.55 });
    }
  }

  private died(e: Enemy): void {
    this.group.remove(e);
    const p = e.def.behaviorParams;
    const c = e.hitCircle();
    sfx(this.scene, "death");
    if (p.explodeRadius) {
      // Exploding deaths have their own burst; everyone else goes in a poof.
      const drawn = this.efx.play("explosion_burst", e.x, e.y - 20, { scale: (p.explodeRadius * 2.4) / 256 }) !== null;
      this.damage.boom(e.x, e.y - 20, p.explodeRadius, p.explodeDamage ?? 2, !drawn);
    } else if (!this.efx.play("death_poof", c.x, c.y, { scale: 0.8 })) this.puff(e.x, e.y - 24);
    this.hooks.drop(e.x, e.y, rollDrops(e.def.drops, this.hooks.levelId, this.rng));
    this.onDeath(e);
  }

  /** A quick puff of smoke (arrivals and deaths). */
  private puff(x: number, y: number): void {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + this.rng();
      const c = this.scene.add.circle(x, y, 10 + this.rng() * 6, 0xd1d5db, 0.7).setDepth(1e6);
      this.scene.tweens.add({ targets: c, x: x + Math.cos(a) * 26, y: y + Math.sin(a) * 18 - 10, alpha: 0, scale: 1.8, duration: 380, onComplete: () => c.destroy() });
    }
  }

  private cellBlocked(x: number, y: number): boolean {
    return !isWalkable(this.dungeon.cells[y]?.[x]) || this.propCells.has(`${x},${y}`);
  }

  /** Cells covered by solid props. Rebuilt only when a prop has been added or broken. */
  private refreshPropCells(): void {
    if (this.props.props.length === this.propCount) return;
    this.propCount = this.props.props.length;
    this.propCells = new Set();
    this.fields.clear();
    for (const p of this.props.props) {
      if (!p.body) continue;
      const { x, y, width, height } = p.body;
      for (let cy = Math.floor((y - height / 2) / TILE); cy <= Math.floor((y + height / 2 - 1) / TILE); cy++) {
        for (let cx = Math.floor((x - width / 2) / TILE); cx <= Math.floor((x + width / 2 - 1) / TILE); cx++) this.propCells.add(`${cx},${cy}`);
      }
    }
  }

  /** The room's flow field toward the player, rebuilt when the player steps into another cell. */
  private field(room: Room, player: { x: number; y: number }): FlowField {
    const tx = Math.floor(player.x / TILE) - room.x, ty = Math.floor(player.y / TILE) - room.y;
    const key = `${tx},${ty}`;
    const cached = this.fields.get(room.id);
    if (cached && cached.key === key) return cached.field;
    const field = buildFlowField(room.w, room.h, (x, y) => this.cellBlocked(room.x + x, room.y + y), tx, ty);
    this.fields.set(room.id, { key, field });
    return field;
  }

  private makeCtx(): BehaviorCtx {
    const self = (a: Agent) => a as Enemy;
    const feetSight = (a: Agent, to: { x: number; y: number }) => hasLineOfSight(this.map.blocksBullets, a, to);
    return {
      now: 0,
      player: { x: 0, y: 0 },
      rng: this.rng,
      pathDir: (a) => {
        const player = this.ctx.player;
        const dx = player.x - a.x, dy = player.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const direct = { x: dx / len, y: dy / len };
        const room = this.dungeon.rooms[self(a).roomId];
        // Close by, with nothing to walk around, or heading for something that is not the player: straight there.
        if (!room || len < TILE * 1.5 || this.offTarget) return direct;
        const cx = Math.floor(a.x / TILE) - room.x, cy = Math.floor(a.y / TILE) - room.y;
        const step = flowStep(this.field(room, player), cx, cy);
        if (!step) return direct;
        // Head for the middle of the next cell.
        const tx = (room.x + cx + step.dx + 0.5) * TILE - a.x, ty = (room.y + cy + step.dy + 0.5) * TILE - a.y;
        const tl = Math.hypot(tx, ty) || 1;
        return { x: tx / tl, y: ty / tl };
      },
      canSee: (a) => !this.blind && feetSight(a, this.ctx.player),
      fire: (a, angle) => {
        const e = self(a);
        const attack = e.def.attack;
        if (!attack || e.disarmed) return;
        const release = (dirAngle: number) => {
          if (e.dead || !e.active || !e.canAct(this.clock.now) || e.disarmed) return;
          const m = e.muzzle();
          for (const dir of shotAngles(dirAngle, attack.spreadDeg ?? 0, attack.count ?? 1, this.rng)) {
            this.shots.fire(m.x, m.y, dir, attack.projectile, attack.speed, attack.damage, undefined, undefined, e.confused ? e : null);
          }
          this.onShot(e, m.x, m.y, dirAngle);
        };
        const shoot = (first: boolean) => {
          if (e.dead || !e.active || !e.canAct(this.clock.now)) return;
          e.playAttack(this.clock.now);
          // Later shots of a burst follow the enemy's current aim. A sheet with a fireFrame shoots on that frame.
          const dirAngle = first ? angle : e.aim;
          const delay = e.fireDelay();
          if (delay > 0) this.clock.after(delay, () => release(dirAngle));
          else release(dirAngle);
        };
        shoot(true);
        for (let i = 1; i < (attack.burst ?? 1); i++) this.clock.after(i * BURST_GAP_MS, () => shoot(false));
      },
      fireRing: (a, count) => {
        const e = self(a);
        const attack = e.def.attack;
        if (!attack) return;
        const m = { x: e.x, y: e.y - BULLET_HEIGHT };
        for (let i = 0; i < count; i++) this.shots.fire(m.x, m.y, e.aim + (i / count) * Math.PI * 2, attack.projectile, attack.speed, attack.damage);
      },
      telegraph: (a, angle, progress, locked) => {
        const e = self(a);
        const from = { x: e.x + Math.cos(angle) * 26, y: e.y - BULLET_HEIGHT + Math.sin(angle) * 18 };
        // Walls are tested at ground level, like the bullet that follows.
        const len = rayDistance((x, y) => this.map.blocksBullets(x, y + BULLET_HEIGHT), from, angle, TILE * 30);
        // A glint off the scope as the aim begins.
        if (progress < 0.08 && this.clock.now >= (e.mem["fxGlint"] ?? 0)) {
          e.mem["fxGlint"] = this.clock.now + 600;
          this.efx.play("sniper_glint", from.x, from.y, { scale: 0.6 });
        }
        this.lasers.lineStyle(locked ? 5 : 2.5, locked ? 0xff2d2d : 0xff5a5a, locked ? 0.95 : 0.4 + progress * 0.45);
        this.lasers.lineBetween(from.x, from.y, from.x + Math.cos(angle) * len, from.y + Math.sin(angle) * len);
        this.lasers.lineStyle(locked ? 2 : 1, 0xffffff, locked ? 0.7 : 0.25);
        this.lasers.lineBetween(from.x, from.y, from.x + Math.cos(angle) * len, from.y + Math.sin(angle) * len);
      },
      summon: (a, id, count, maxAlive) => {
        const e = self(a);
        const room = this.dungeon.rooms[e.roomId];
        const mine = this.alive().filter((o) => o.summonedBy === e).length;
        const n = Math.min(count, maxAlive - mine);
        if (!room || n <= 0) return false;
        // Free cells next to the summoner, nearest first.
        const cells = this.freeCells(room)
          .map((c) => ({ x: (c.x + 0.5) * TILE, y: (c.y + 0.5) * TILE }))
          .filter((c) => Math.hypot(c.x - e.x, c.y - e.y) > TILE * 0.9)
          .sort((p, q) => Math.hypot(p.x - e.x, p.y - e.y) - Math.hypot(q.x - e.x, q.y - e.y));
        let called = 0;
        for (const c of cells.slice(0, n)) {
          const minion = this.spawn(id, c.x, c.y, e.roomId);
          if (!minion) break;
          minion.summonedBy = e;
          called++;
        }
        return called > 0;
      },
      stun: (a, ms) => self(a).stun(this.clock.now, ms),
      explode: (a) => self(a).die(),
      beep: () => blip(this.scene, 1900, 60, 0.04),
    };
  }
}
