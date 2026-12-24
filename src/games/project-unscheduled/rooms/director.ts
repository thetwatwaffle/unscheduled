/**
 * Runs the rooms of one map: locks a combat room when the player walks in,
 * sends its waves, opens it when the last enemy falls, and looks after
 * chests and the exit portal.
 */
import * as Phaser from "phaser";
import { ITEM_FRAMES, ITEMS_ATLAS } from "../assetManifest";
import type { Clock } from "../clock";
import type { EnemySystem } from "../combat/enemySystem";
import { between, chestLoot } from "../combat/loot";
import type { PickupSystem } from "../combat/pickups";
import type { Rng } from "../combat/rules";
import { sfx } from "../combat/sound";
import { CHEST, TILE } from "../config";
import { shake } from "../fx";
import { FONT } from "../scenes/ui";
import type { Dungeon, Room } from "../dungeon/generator";
import type { DungeonMap } from "../dungeon/tilemap";
import { ENEMIES } from "../enemies";
import { WAVE_RULES, type MapDef } from "../levels";
import type { ChestTier } from "../weapons";
import { composeWave, RoomTracker, waveBudget, waveOver } from "./waves";

interface Fight { room: Room; wave: number; total: number; startedAt: number; pending: boolean }
interface Chest { x: number; y: number; roomId: number; tier: ChestTier; image: Phaser.GameObjects.Image; open: boolean; /** A weapon it always holds (a boss chest). */ weaponId?: string }

export interface DirectorHooks {
  banner(text: string, big: boolean): void;
  /** Something the minimap shows changed: a room's state, the player's room, a chest or the portal. */
  changed(): void;
  /** The last wave of a combat room fell. */
  roomCleared(room: Room): void;
  /** The player stepped into the exit portal. */
  portalEntered(): void;
  /** A chest was just opened (sound, bonus pickups). */
  chestOpened?(x: number, y: number, tier: ChestTier): void;
}

export interface DirectorConfig {
  levelId: number;
  mapIndex: number;
  map: MapDef;
  /** The boss stage: no portal here (the boss fight ends the level). */
  boss?: boolean;
  /** Test switch: every wave is made of this one enemy type. */
  onlyEnemy?: string | undefined;
}

const CHEST_RADIUS = 64;
const PORTAL_RADIUS = 44;

export class RoomDirector {
  readonly tracker: RoomTracker;
  private fight: Fight | null = null;
  private chests: Chest[] = [];
  private portal: Phaser.GameObjects.Image | null = null;
  private portalUsed = false;
  private player = { x: 0, y: 0 };
  private nearChest: Chest | null = null;
  private readonly chestTip: Phaser.GameObjects.Text;
  /** The room the player is in, or was last in. */
  current: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dungeon: Dungeon,
    private readonly map: DungeonMap,
    private readonly enemies: EnemySystem,
    private readonly pickups: PickupSystem,
    private readonly cfg: DirectorConfig,
    private readonly hooks: DirectorHooks,
    private readonly clock: Clock,
    private readonly rng: Rng = Math.random,
  ) {
    this.tracker = new RoomTracker(dungeon.rooms);
    this.current = dungeon.start.id;
    this.chestTip = scene.add.text(0, 0, "E: open", { fontFamily: FONT, fontSize: "16px", fontStyle: "bold", color: "#fde68a", stroke: "#000000", strokeThickness: 4 }).setOrigin(0.5, 1).setDepth(2e6).setVisible(false);
    for (const room of dungeon.rooms) if (room.type === "chest") this.addChest(room, this.rng() < CHEST.silverChance ? "silver" : "gold");
    hooks.changed();
    this.checkPortal();
  }

  /** The room whose floor the player stands on, a tile clear of its gates. */
  private roomAt(px: number, py: number): Room | undefined {
    const cx = px / TILE, cy = py / TILE;
    return this.dungeon.rooms.find((r) => cx >= r.x + 1 && cx < r.x + r.w - 1 && cy >= r.y + 1 && cy < r.y + r.h - 1);
  }

  update(now: number, px: number, py: number): void {
    this.player = { x: px, y: py };
    const room = this.roomAt(px, py);
    if (room && (room.id !== this.current || this.tracker.phase(room.id) === "unvisited")) {
      this.current = room.id;
      if (this.tracker.phase(room.id) === "unvisited" && this.tracker.enter(room.id) === "fighting") this.begin(room, now);
      this.hooks.changed();
    }

    const f = this.fight;
    if (f && !f.pending) {
      const isLast = f.wave === f.total - 1;
      if (waveOver(this.enemies.aliveIn(f.room.id), now - f.startedAt, isLast, WAVE_RULES)) {
        if (isLast) this.clear(f.room);
        else this.queueWave(f, f.wave + 1, WAVE_RULES.nextWaveDelayMs);
      }
    }

    // The closed chest within reach (E opens it).
    this.nearChest = this.chests.find((c) => !c.open && Phaser.Math.Distance.Between(px, py, c.x, c.y) <= CHEST_RADIUS) ?? null;
    this.chestTip.setVisible(this.nearChest !== null);
    if (this.nearChest) this.chestTip.setPosition(this.nearChest.x, this.nearChest.y - 52);
    if (this.portal && !this.portalUsed && Phaser.Math.Distance.Between(px, py, this.portal.x, this.portal.y + 30) <= PORTAL_RADIUS) {
      this.portalUsed = true;
      this.hooks.portalEntered();
    }
  }

  /** Doors slam shut and the first wave is on its way. */
  private begin(room: Room, now: number): void {
    this.map.setRoomLocked(room.id, true);
    shake(this.scene, 140, 0.004);
    sfx(this.scene, "door");
    const total = between(this.cfg.map.waves, this.rng);
    this.fight = { room, wave: 0, total, startedAt: now, pending: true };
    this.queueWave(this.fight, 0, WAVE_RULES.firstWaveDelayMs);
  }

  private queueWave(f: Fight, wave: number, delayMs: number): void {
    f.wave = wave;
    f.pending = true;
    this.clock.after(delayMs, () => {
      if (this.fight !== f) return;
      this.spawnWave(f);
      f.startedAt = this.clock.now;
      f.pending = false;
    });
  }

  private spawnWave(f: Fight): void {
    const { levelId, mapIndex, map, onlyEnemy } = this.cfg;
    const budget = waveBudget(map.waveBudgetBase, levelId, mapIndex, f.wave);
    const pool = onlyEnemy ? ENEMIES.filter((e) => e.id === onlyEnemy) : ENEMIES;
    const slot = { level: levelId, map: mapIndex + 1, wave: onlyEnemy ? 99 : f.wave + 1 };
    const ids = composeWave(pool, slot, budget, this.rng, WAVE_RULES.maxEnemies);
    if (f.total > 1) this.hooks.banner(`Wave ${f.wave + 1}/${f.total}`, false);

    // Away from the player; if the room is too cramped for that, anywhere free.
    const player = this.player;
    const cells = Phaser.Utils.Array.Shuffle(this.enemies.freeCells(f.room).map((c) => ({ x: (c.x + 0.5) * TILE, y: (c.y + 0.5) * TILE })));
    const far = cells.filter((c) => Math.hypot(c.x - player.x, c.y - player.y) >= WAVE_RULES.spawnMinTiles * TILE);
    const spots = far.length >= ids.length ? far : cells;
    ids.forEach((id, i) => {
      const spot = spots[i % Math.max(1, spots.length)];
      if (spot) this.enemies.spawn(id, spot.x, spot.y, f.room.id);
    });
  }

  /** Last wave dead: open up, reward, maybe a chest, and the portal once every room is done. */
  private clear(room: Room): void {
    this.fight = null;
    this.tracker.clear(room.id);
    this.map.setRoomLocked(room.id, false);
    this.hooks.banner("CLEAR", true);
    sfx(this.scene, "clear");
    const x = room.cx * TILE, y = (room.cy + 0.5) * TILE;
    const { reward, chestChance } = this.cfg.map;
    for (let i = between(reward.coins, this.rng); i > 0; i--) this.pickups.spawn("coin", x, y, 70);
    for (let i = between(reward.energy, this.rng); i > 0; i--) this.pickups.spawn("energy", x, y, 70);
    if (this.rng() < chestChance) this.addChest(room, "wood");
    // A few rooms hold the objective powders.
    if (this.rng() < 0.35) this.pickups.spawn(this.rng() < 0.5 ? "powder_7oh" : "powder_mgm15", x, y, 50);
    this.hooks.roomCleared(room);
    this.checkPortal();
    this.hooks.changed();
  }

  private addChest(room: Room, tier: ChestTier): void {
    this.dropChest(room.cx * TILE, (room.cy - 1) * TILE, room.id, tier);
  }

  /** Puts a closed chest on the floor (room chests, and the boss's). */
  dropChest(x: number, y: number, roomId: number, tier: ChestTier, weaponId?: string): void {
    // Wood has its own art; silver, gold and boss chests share the rare art, told apart by tint.
    const image = this.scene.add.image(x, y, ITEMS_ATLAS, tier === "wood" ? ITEM_FRAMES.chests.closed : ITEM_FRAMES.chests.rareClosed)
      .setOrigin(0.5, 0.85).setScale(0.55).setDepth(y).setTint(CHEST.tint[tier]);
    this.chests.push({ x, y, roomId, tier, image, open: false, ...(weaponId ? { weaponId } : {}) });
    this.hooks.changed();
  }

  /** E: opens the chest within reach. Returns false when there is none. */
  openNearChest(): boolean {
    const chest = this.nearChest;
    if (!chest || chest.open) return false;
    chest.open = true;
    this.nearChest = null;
    this.chestTip.setVisible(false);
    // Keep the chest's own origin: setFrame would otherwise move it to the frame's pivot.
    chest.image.setFrame(chest.tier === "wood" ? ITEM_FRAMES.chests.open : ITEM_FRAMES.chests.rareOpen, false, false);
    // A bouncy squash as the lid pops.
    this.scene.tweens.add({ targets: chest.image, scaleY: 0.4, scaleX: 0.64, duration: 90, yoyo: true, ease: "Quad.easeOut" });
    const loot = chestLoot(chest.tier, this.cfg.levelId, this.rng);
    const weaponId = chest.weaponId ?? loot.weaponId;
    if (weaponId) this.pickups.spawnWeapon(weaponId, chest.x, chest.y + 56);
    // A chest with a set weapon holds a second, rolled one as well.
    if (chest.weaponId && loot.weaponId && loot.weaponId !== chest.weaponId) this.pickups.spawnWeapon(loot.weaponId, chest.x + 60, chest.y + 56);
    this.hooks.chestOpened?.(chest.x, chest.y + 30, chest.tier);
    for (let i = loot.coins; i > 0; i--) this.pickups.spawn("coin", chest.x, chest.y + 30, 60);
    for (let i = loot.energy; i > 0; i--) this.pickups.spawn("energy", chest.x, chest.y + 30, 60);
    if (loot.heart) this.pickups.spawn("heart", chest.x, chest.y + 30, 60);
    this.hooks.changed();
    return true;
  }

  /** True when a closed chest is within reach. */
  get chestInReach(): boolean {
    return this.nearChest !== null;
  }

  /** Ids of rooms that still hold an unopened chest. */
  chestRooms(): number[] {
    return this.chests.filter((c) => !c.open).map((c) => c.roomId);
  }

  /** True while a room's doors are shut on the player. */
  get locked(): boolean {
    return this.fight !== null;
  }

  get portalOpen(): boolean {
    return this.portal !== null;
  }

  /** The portal appears in the exit room once every combat room is cleared. */
  private checkPortal(): void {
    if (this.portal || this.cfg.boss || !this.tracker.allCombatCleared) return;
    const room = this.dungeon.exit;
    const x = room.cx * TILE, y = (room.cy - 0.5) * TILE;
    this.portal = this.scene.add.image(x, y, "pickup.portal").setDepth(y - 40).setScale(0);
    this.scene.tweens.add({ targets: this.portal, scale: 1, duration: 400, ease: "Back.easeOut" });
    this.scene.tweens.add({ targets: this.portal, angle: 360, duration: 4000, repeat: -1 });
    // After the CLEAR flash has had its moment.
    this.clock.after(1300, () => this.hooks.banner("The portal is open", false));
  }
}
