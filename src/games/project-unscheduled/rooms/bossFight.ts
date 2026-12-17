/**
 * The boss stage from start to finish: the intro when the player walks in, the
 * fight, the death sequence and its loot, and the level-clear moment when both
 * powders are picked up.
 */
import * as Phaser from "phaser";
import { animMs, resolveBossAnim, type BossDef, type BossStatus } from "../bosses";
import type { Clock } from "../clock";
import type { DamageSystem } from "../combat/damage";
import type { EnemySystem } from "../combat/enemySystem";
import type { PickupKind } from "../combat/pickups.rules";
import type { PickupSystem } from "../combat/pickups";
import { sfx } from "../combat/sound";
import { CAMERA_LERP, TILE } from "../config";
import type { Dungeon, Room } from "../dungeon/generator";
import type { PropSystem } from "../dungeon/props";
import type { DungeonMap } from "../dungeon/tilemap";
import { Boss } from "../entities/Boss";
import type { Enemy } from "../entities/Enemy";
import { reducedMotion, shake } from "../fx";

type Phase = "waiting" | "intro" | "fight" | "dying" | "loot" | "clear";

export interface BossFightDeps {
  def: BossDef;
  dungeon: Dungeon;
  map: DungeonMap;
  props: PropSystem;
  enemies: EnemySystem;
  damage: DamageSystem;
  pickups: PickupSystem;
  player: Phaser.Physics.Arcade.Sprite;
  damagePlayer(amount: number): void;
  /** Stops the player acting (and being hurt) during the intro. */
  freeze(on: boolean): void;
  /** Health or shield changed (null = hide the bar). */
  status(status: BossStatus | null): void;
  /** The name card at the start of the fight. */
  intro(def: BossDef): void;
  banner(text: string, big: boolean): void;
  dropChest(x: number, y: number, roomId: number, weaponId?: string): void;
  /** The slam landed or a new phase began (sound, effects, floor hazards). */
  bossEvent(kind: "slam" | "phase", x: number, y: number): void;
  /** Both powders are safe: the level is won. */
  levelClear(): void;
}

const INTRO_MS = 2600;

export class BossFight {
  readonly boss: Boss;
  phase: Phase = "waiting";
  private readonly room: Room;
  private minions: Enemy[] = [];
  private readonly saved = new Set<PickupKind>();

  constructor(private readonly scene: Phaser.Scene, private readonly d: BossFightDeps, private readonly clock: Clock) {
    this.room = d.dungeon.exit;
    this.boss = new Boss(scene, this.room.cx * TILE, (this.room.y + 6) * TILE, d.def, {
      player: () => d.player,
      damagePlayer: d.damagePlayer,
      shots: d.enemies.shots,
      summon: (id) => this.summon(id),
      minions: () => this.aliveMinions().length,
      blocked: d.map.blocksBullets,
      shake: (ms, intensity) => shake(scene, ms, intensity),
      event: d.bossEvent,
      // Once he is dying the bar is gone for good.
      changed: () => { if (this.phase === "fight") d.status(this.boss.status()); },
      died: () => this.died(),
    }, clock);
    scene.physics.add.collider(this.boss, d.map.ground);
    scene.physics.add.collider(this.boss, d.props.solids);
    d.damage.extra.push(this.boss);
  }

  update(now: number, inArena: boolean): void {
    if (this.phase === "waiting" && inArena) this.begin();
    this.boss.tick(now);
  }

  /** A pickup was collected: after the boss falls, both powders together win the level. */
  collected(kind: PickupKind): void {
    if (this.phase !== "loot" || (kind !== "powder_7oh" && kind !== "powder_mgm15")) return;
    this.saved.add(kind);
    if (this.saved.size < 2) return;
    this.phase = "clear";
    this.d.levelClear();
  }

  /** Doors shut, the camera shows him, his name card comes up, then the fight starts. */
  private begin(): void {
    this.phase = "intro";
    const { d, scene } = this;
    const cam = scene.cameras.main;
    d.map.setRoomLocked(this.room.id, true);
    sfx(scene, "door");
    shake(scene, 140, 0.004);
    d.freeze(true);
    d.intro(d.def);
    // The intro is a cutscene: the game clock stands still while the player is frozen, so it runs on the scene's own timer.
    const pan = !reducedMotion();
    if (pan) {
      cam.stopFollow();
      cam.pan(this.boss.x, this.boss.y - 80, 800, "Sine.easeInOut");
      scene.time.delayedCall(INTRO_MS - 700, () => cam.pan(d.player.x, d.player.y, 650, "Sine.easeInOut"));
    }
    scene.time.delayedCall(INTRO_MS, () => {
      if (pan) cam.startFollow(d.player, true, CAMERA_LERP, CAMERA_LERP);
      d.freeze(false);
      this.phase = "fight";
      this.boss.wake(this.clock.now);
      d.status(this.boss.status());
    });
  }

  private aliveMinions(): Enemy[] {
    this.minions = this.minions.filter((m) => m.active && !m.dead);
    return this.minions;
  }

  /** One enemy from the registry, on a free cell a few tiles from the boss. */
  private summon(id: string): boolean {
    const b = this.boss;
    const cells = this.d.enemies.freeCells(this.room)
      .map((c) => ({ x: (c.x + 0.5) * TILE, y: (c.y + 0.5) * TILE }))
      .filter((c) => { const dist = Math.hypot(c.x - b.x, c.y - b.y); return dist > TILE * 1.5 && dist < TILE * 5 && Math.hypot(c.x - this.d.player.x, c.y - this.d.player.y) > TILE * 2; });
    const cell = cells[Math.floor(Math.random() * cells.length)];
    const minion = cell ? this.d.enemies.spawn(id, cell.x, cell.y, this.room.id) : null;
    if (!minion) return false;
    this.minions.push(minion);
    return true;
  }

  /** Slow motion, a harmless burst of bullets, explosions; then the loot and the doors open. */
  private died(): void {
    const { d, scene, boss } = this;
    const death = d.def.death;
    this.phase = "dying";
    d.status(null);
    // He is no longer a target: auto-aim and bullets ignore the body.
    d.damage.extra.splice(d.damage.extra.indexOf(boss), 1);
    d.enemies.shots.clearAll();
    for (const m of this.aliveMinions()) m.die();
    const c = boss.hitCircle();
    for (let i = 0; i < death.ringCount; i++) {
      d.enemies.shots.fire(c.x, c.y, (i / death.ringCount) * Math.PI * 2, d.def.patterns.ring.projectile, 520, 0, d.def.patterns.ring.tint, death.ringFadeMs);
    }
    // Slow motion: physics, tweens and animations all run at a fraction of their speed for a moment.
    const slow = !reducedMotion();
    if (slow) {
      scene.physics.world.timeScale = 3;
      scene.tweens.timeScale = 0.35;
      boss.anims.timeScale = 0.5;
    }
    for (let i = 0; i < 5; i++) {
      this.clock.after(i * 260, () => {
        d.damage.fx("fx/explosion", c.x + (Math.random() - 0.5) * 110, c.y + (Math.random() - 0.5) * 110, 0, 0.9 + Math.random() * 0.6);
        sfx(scene, "explosion");
        shake(scene, 160, 0.008);
      });
    }
    this.clock.after(death.slowMoMs, () => {
      scene.physics.world.timeScale = 1;
      scene.tweens.timeScale = 1;
      boss.anims.timeScale = 1;
    });
    // The loot waits for his death animation to finish (it ran at half speed during the slow motion).
    const deathKey = resolveBossAnim(d.def, "death", "S");
    const deathAnim = deathKey ? d.def.sprite.anims[deathKey] : undefined;
    const deathMs = deathAnim ? animMs(deathAnim) : 0;
    const left = slow ? Math.max(0, deathMs - death.slowMoMs * 0.5) : Math.max(0, deathMs - death.slowMoMs);
    this.clock.after(death.slowMoMs + left + 250, () => {
      scene.tweens.add({ targets: boss, alpha: 0, duration: 500 });
      for (let i = 0; i < death.coins; i++) d.pickups.spawn("coin", boss.x, boss.y, 150);
      d.pickups.spawn("powder_7oh", boss.x - 46, boss.y + 30, 12);
      d.pickups.spawn("powder_mgm15", boss.x + 46, boss.y + 30, 12);
      d.dropChest(boss.x, boss.y - 70, this.room.id, d.def.chestWeapon);
      d.map.setRoomLocked(this.room.id, false);
      d.banner("Grab the powder!", false);
      this.phase = "loot";
    });
  }
}
