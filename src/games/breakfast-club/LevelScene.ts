/**
 * The playable level. Feet positions (x, y) are the truth; height is only ever drawn. Every picture sorts by
 * its ground line, so walls and cover hide what is behind them.
 */
import * as Phaser from "phaser";
import { ITEMS, effectFrames, foeKey, heroKey, prepareArt } from "./art";
import { assetUrl, BOX_FILE, foeFile, heroFile, ITEMS_FILE } from "./assetUrls";
import type { Controls } from "./controls";
import { FOE_ART, ITEM_FRAMES } from "./frames";
import { buildLevel, FLOOR, foeHealth, isBlock, MAP_H, MAP_W, TILE, tileKey, WALL } from "./level";
import type { Block, LevelMap, Room } from "./level";
import { Puppet } from "./puppet";
import type { PuppetPlayer } from "./puppet";
import { FOES, heroById, STATUSES, weaponById } from "./roster";
import type { FoeRule } from "./roster";
import {
  angDiff,
  bounceTargets,
  canAttack,
  dir8,
  dist,
  inSwing,
  lootPool,
  rnd,
  scoreRun,
  snapScroll,
  takeHit,
  weaponFrame,
} from "./rules";
import type { Sound } from "./sound";
import { pickToy, toyById, TOY_RULES } from "./toys";
import type { ToyId } from "./toys";
import { buildTiles, WALL_H } from "./tiles";
import type {
  FoeArt,
  FoeKind,
  GameHost,
  GunWeapon,
  Hero,
  HeroId,
  LaserWeapon,
  MeleeWeapon,
  Pair,
  Point,
  RailWeapon,
  SlamWeapon,
  StatusId,
  Weapon,
  WeaponId,
} from "./types";

const T = TILE;
/** Top running speed in level pixels per second. */
const SPEED = 96;
/** Tiles shown from top to bottom on a wide screen. */
const VIEW_TILES = 14.5;
/** Height bullets fly at, and height of the hands. */
const LIFT = 9;
const HAND = 5;
const GUN_SCALE = 0.165;

type Img = Phaser.GameObjects.Image;
type Box = Phaser.GameObjects.Rectangle;

/** What a run keeps from one level to the next. */
export interface Carry {
  level: number;
  hp: number;
  energy: number;
  coins: number;
  slots: [WeaponId, WeaponId | null];
  gun: 0 | 1;
  toys: ToyId[];
  defeated: number;
  timeMs: number;
}
/** The cereal table: its picture, and how big it stands in the level (three tiles wide). */
const TABLE = { key: "cereal_box", w: 128, h: 152, feet: 140, scale: 0.42, frames: 16 };

export interface LevelData {
  /** Null on level 1. */
  carry: Carry | null;
  hero: HeroId;
  weapon: WeaponId;
  controls: Controls;
  sound: Sound;
  host: GameHost;
  reduced: boolean;
}
interface Player extends PuppetPlayer {
  def: Hero;
  hp: number;
  armor: number;
  energy: number;
  coins: number;
  /** Two weapon slots; slot 0 always holds something. */
  slots: [Weapon, Weapon | null];
  gun: 0 | 1;
  shotAt: number;
  heldAt: number;
  next: number;
  rollCd: number;
  ry: number;
  /** Cannot be hurt until then. */
  safe: number;
  kick: number;
  /** Where the weapon points on screen, easing towards the aim, and which side it shows (1 or -1, rolling between). */
  show: number | null;
  roll: number;
  swing: { t: number; ms: number; half: number; side: number } | null;
  near: WeaponDrop | null;
  trickle: number;
  armorT: number;
  ghostT: number;
  toys: ToyId[];
}
interface Foe extends Point {
  kind: FoeKind;
  rule: FoeRule;
  art: FoeArt;
  hp: number;
  vx: number;
  vy: number;
  t: number;
  mode: "move" | "aim";
  burst: number;
  step: number;
  flash: number;
  side: number;
  st: Map<StatusId, { until: number; next: number }>;
  look: number;
  /** ms since the last shot; Infinity while taking aim. */
  atk: number;
  dead: boolean;
  pend: number;
  numAt: number;
  img: Img;
  shade: Img;
  overlay: Img | null;
}
interface Shot extends Point {
  vx: number;
  vy: number;
  img: Img;
  light: Img;
  life: number;
  dead: boolean;
  damage: number;
  /** null = fired by an enemy. */
  weapon: GunWeapon | null;
  pierce: number;
  hit: Set<Foe>;
}
interface Cover {
  block: Block | "lamp" | "table";
  x: number;
  y: number;
  hp: number;
  img: Img | null;
  shade: Box | null;
}
interface WeaponDrop extends Point {
  kind: "weapon";
  weapon: Weapon;
  img: Img;
  light: Img;
}
interface Toaster extends Point {
  kind: "toaster";
  open: boolean;
}
interface Pickup extends Point {
  kind: "coin" | "energy" | "heart";
  vx: number;
  vy: number;
  z: number;
  vz: number;
  age: number;
  img: Img;
}
type Item = WeaponDrop | Toaster | Pickup;
interface Light {
  img: Img;
  level: number;
  phase: number;
}
interface HitLook {
  color?: number;
  big?: boolean;
  quiet?: boolean;
}

export class LevelScene extends Phaser.Scene {
  private pick!: LevelData;
  private map!: LevelMap;
  private p!: Player;
  private puppet!: Puppet;
  private gunImg!: Img;
  private heroShade!: Img;
  private heroRing!: Img;
  private cam: Point = { x: 0, y: 0 };
  private cover = new Map<string, Cover>();
  private gateUp = new Set<string>();
  private gateImgs = new Map<Room, { img: Img; x: number; y: number }[]>();
  private foes: Foe[] = [];
  private shots: Shot[] = [];
  private items: Item[] = [];
  private glows: Light[] = [];
  private bits: { img: Img; vx: number; vy: number; t: number }[] = [];
  private effects: { img: Img; frames: string[]; t: number }[] = [];
  private rays: { parts: Img[]; until: number }[] = [];
  private fallen: { foe: Foe; t: number }[] = [];
  private path = new Map<string, number>();
  private portal: Point | null = null;
  private room: Room | null = null;
  private here: Room | null = null;
  private clock = 0;
  private freeze = 0;
  private flowT = 0;
  private hitSoundT = 0;
  private over = false;
  private level = 1;
  private startMs = 0;
  private table: (Point & { img: Img; hint: Img; open: boolean }) | null = null;
  private nearTable = false;
  private defeated = 0;
  private hudT = 0;

  constructor() {
    super("level");
  }

  init(data: LevelData): void {
    this.pick = data;
  }

  /* ---- loading ---- */
  preload(): void {
    const want = heroKey(this.pick.hero);
    // Only the chosen hero stays in memory.
    for (const k of this.textures.getTextureKeys())
      if (k.startsWith("hero_") && k !== want) this.textures.remove(k);
    const image = (key: string, file: string): void => {
      const url = assetUrl(file);
      if (url && !this.textures.exists(key)) this.load.image(key, url);
    };
    image(want, heroFile(this.pick.hero));
    image(ITEMS, ITEMS_FILE);
    const box = assetUrl(BOX_FILE);
    if (box && !this.textures.exists(TABLE.key))
      this.load.spritesheet(TABLE.key, box, { frameWidth: TABLE.w, frameHeight: TABLE.h });
    for (const kind of ["grunt", "shotgun", "drone"] as const) {
      const url = assetUrl(foeFile(kind));
      if (url && !this.textures.exists(foeKey(kind)))
        this.load.spritesheet(foeKey(kind), url, {
          frameWidth: FOE_ART[kind].w,
          frameHeight: FOE_ART[kind].h,
        });
    }
  }

  create(): void {
    if (!this.textures.exists("art")) buildTiles(this.textures);
    prepareArt(this.textures, this.pick.hero);
    this.reset();
    this.paintGround();
    this.raiseWalls();
    this.dressRooms();

    const [sx, sy] = this.map.spawn;
    const def = heroById(this.pick.hero);
    const kept = this.pick.carry;
    this.p = {
      x: (sx + 0.5) * T,
      y: (sy + 0.5) * T,
      vx: 0,
      vy: 0,
      aim: 0,
      rollT: 0,
      rx: 0,
      ry: 0,
      hurtAt: -1e9,
      slam: null,
      charge: null,
      calm: 1,
      deadAt: 0,
      wonAt: 0,
      def,
      hp: kept ? Math.min(def.stats.maxHp, kept.hp + 2) : def.stats.maxHp,
      armor: def.stats.maxArmor,
      energy: kept ? Math.max(kept.energy, 100) : def.stats.maxEnergy,
      coins: kept?.coins ?? 0,
      slots: kept
        ? [weaponById(kept.slots[0]), kept.slots[1] ? weaponById(kept.slots[1]) : null]
        : [weaponById(def.weapon ?? this.pick.weapon), null],
      gun: 0,
      shotAt: -1e9,
      heldAt: 0,
      next: 0,
      rollCd: 0,
      safe: 0,
      kick: 0,
      show: null,
      roll: 1,
      swing: null,
      near: null,
      trickle: 0,
      armorT: 0,
      ghostT: 0,
      toys: [...(kept?.toys ?? [])],
    };
    this.heroShade = this.add.image(0, 0, "shade").setDepth(-3);
    this.heroRing = this.tile("ring").setDepth(-2);
    this.puppet = new Puppet(this, def.id, this.pick.reduced, (x, y) => this.dust(x, y));
    this.gunImg = this.item("inhand/milk_staff_0");
    this.hold(kept?.gun ?? 0);

    const c = this.cameras.main;
    c.setBackgroundColor("#050308");
    c.setRoundPixels(false);
    this.cam = { x: this.p.x, y: this.p.y };
    this.fit();
    this.scale.on("resize", this.fit, this);
    this.events.once("shutdown", () => this.scale.off("resize", this.fit, this));
    this.look();
    this.sendHud();
    const { host, controls } = this.pick;
    if (kept) host.onBanner(`Level ${this.level}`);
    if (this.table)
      host.onTip(
        `There's a toy in the cereal box! ${controls.touch ? "Walk up and tap Open." : "Walk up and press E."}`,
      );
    else if (!kept)
      host.onTip(
        controls.touch
          ? "Hold Fire to auto-aim. Roll dodges bullets."
          : "WASD to move, mouse to shoot, Shift to roll, Q to swap",
      );
    host.onReady();
  }

  private reset(): void {
    const kept = this.pick.carry;
    this.level = kept?.level ?? 1;
    this.startMs = kept?.timeMs ?? 0;
    this.table = null;
    this.nearTable = false;
    this.map = buildLevel(this.level);
    this.cover = new Map();
    this.gateUp = new Set();
    this.gateImgs = new Map();
    this.foes = [];
    this.shots = [];
    this.items = [];
    this.glows = [];
    this.bits = [];
    this.effects = [];
    this.rays = [];
    this.fallen = [];
    this.path = new Map();
    this.portal = null;
    this.room = null;
    this.here = null;
    this.clock = this.freeze = this.flowT = this.hitSoundT = this.hudT = 0;
    this.defeated = kept?.defeated ?? 0;
    this.over = false;
  }

  private tile(frame: string): Img {
    return this.add.image(0, 0, "art", frame);
  }
  private item(frame: string): Img {
    return this.add.image(0, 0, ITEMS, frame);
  }
  private get weapon(): Weapon {
    return this.p.slots[this.p.gun] ?? this.p.slots[0];
  }
  private get otherSlot(): 0 | 1 {
    return this.p.gun === 0 ? 1 : 0;
  }
  private snd(...args: Parameters<Sound["play"]>): void {
    this.pick.sound.play(...args);
  }

  /* ---- camera ---- */
  /** Whole-number zoom keeps every art pixel the same size. */
  private fit(): void {
    const { width: w, height: h } = this.scale;
    const want = w > h ? h / (VIEW_TILES * T) : w / (13 * T);
    this.cameras.main.setZoom(Math.max(1, Math.round(want)));
  }
  private look(): void {
    const c = this.cameras.main;
    c.setScroll(snapScroll(this.cam.x, c.width, c.zoom), snapScroll(this.cam.y, c.height, c.zoom));
  }
  private shake(n: number): void {
    if (!this.pick.reduced) this.cameras.main.shake(110, n / 1600);
  }

  /* ---- drawing the level ---- */
  private paintGround(): void {
    if (this.textures.exists("ground")) this.textures.remove("ground");
    const t = this.textures.createCanvas("ground", MAP_W * T, MAP_H * T);
    if (!t) return;
    const g = t.getContext();
    const src = this.textures.get("art");
    const picture = src.getSourceImage() as HTMLCanvasElement;
    const noise = (x: number, y: number, s: number): number => {
      const v = Math.sin(x * 12.98 + y * 78.23 + s) * 43758.54;
      return v - Math.floor(v);
    };
    const { cells, theme } = this.map;
    const eachFloor = (fn: (x: number, y: number) => void): void =>
      cells.forEach((row, y) => row.forEach((c, x) => c === FLOOR && fn(x, y)));
    eachFloor((x, y) => {
      const patch = noise(Math.floor(x / 2), Math.floor(y / 2), 3) < 0.16 && noise(x, y, 5) < 0.7;
      const r = noise(x, y, 1);
      const kind = patch ? 5 : r < 0.05 ? 3 : r < 0.13 ? 4 : Math.floor(noise(x, y, 9) * 3);
      const f = src.get(`${theme[y]?.[x] ?? "kitchen"}.floor${kind}`);
      g.drawImage(picture, f.cutX, f.cutY, f.width, f.height, x * T, y * T, f.width, f.height);
    });
    // One light direction for the whole level: shadows fall right and down.
    g.fillStyle = "rgba(4,2,9,.5)";
    eachFloor((x, y) => {
      const left = cells[y]?.[x - 1] === WALL;
      const top = cells[y - 1]?.[x] === WALL;
      if (top) g.fillRect(x * T, y * T, T, 7);
      if (left) g.fillRect(x * T, y * T + (top ? 7 : 0), 6, T - (top ? 7 : 0));
    });
    t.refresh();
    this.add.image(0, 0, "ground").setOrigin(0).setDepth(-10);
  }
  private raiseWalls(): void {
    const { cells, theme } = this.map;
    cells.forEach((row, y) =>
      row.forEach((c, x) => {
        if (c !== WALL) return;
        const k = theme[y]?.[x] ?? "kitchen";
        const d = (y + 1) * T;
        this.tile(`${k}.cap${(x * 7 + y * 13) % 9 === 0 ? 1 : 0}`)
          .setOrigin(0)
          .setPosition(x * T, y * T - WALL_H)
          .setDepth(d);
        if (cells[y + 1]?.[x] !== WALL)
          this.tile(`${k}.face`)
            .setOrigin(0)
            .setPosition(x * T, d - WALL_H)
            .setDepth(d);
      }),
    );
  }
  private dressRooms(): void {
    for (const r of this.map.rooms) {
      this.gateImgs.set(
        r,
        r.gates.map(([x, y]) => ({
          x,
          y,
          img: this.tile("gate.down")
            .setOrigin(0, 1)
            .setPosition(x * T, (y + 1) * T)
            .setDepth(-5),
        })),
      );
      for (const [x, y] of r.lamps) this.lamp(x, y);
      r.cover.forEach((row, j) =>
        [...row].forEach((c, i) => isBlock(c) && this.block(r.x + i, r.y + j, c)),
      );
      if (r.type === "chest") this.toaster((r.x + r.w / 2) * T, (r.y + 4) * T);
    }
    if (this.map.table) this.cerealTable(...this.map.table);
  }
  private lamp(x: number, y: number): void {
    const px = (x + 0.5) * T;
    const py = (y + 1) * T - 1;
    this.cover.set(tileKey(x, y), { block: "lamp", x, y, hp: Infinity, img: null, shade: null });
    this.groundShade(x, y);
    this.tile("lamp").setOrigin(0.5, 1).setPosition(px, py).setDepth(py);
    this.light(px, py - 10, 0xffa83a, 0.55, 1.15);
  }
  private light(x: number, y: number, tint: number, level: number, size: number): Light {
    const img = this.add
      .image(x, y, "glow")
      .setBlendMode("ADD")
      .setTint(tint)
      .setAlpha(level)
      .setScale(size)
      .setDepth(90000);
    const made: Light = { img, level, phase: Math.random() * 9 };
    this.glows.push(made);
    return made;
  }
  private groundShade(x: number, y: number): Box {
    return this.add
      .rectangle(x * T + 5, y * T + 5, T, T, 0x040209, 0.45)
      .setOrigin(0)
      .setDepth(-6);
  }
  private block(x: number, y: number, block: Block): void {
    const d = (y + 1) * T;
    const art = { C: "crate", B: "barrel", K: "counter", P: "bush" }[block];
    const img = this.tile(art)
      .setOrigin(0.5, 1)
      .setPosition((x + 0.5) * T, d)
      .setDepth(d);
    const hp = block === "K" ? Infinity : block === "P" ? 6 : 5;
    this.cover.set(tileKey(x, y), { block, x, y, hp, img, shade: this.groundShade(x, y) });
  }
  private cerealTable(left: number, row: number): void {
    for (let x = left; x < left + 3; x++)
      this.cover.set(tileKey(x, row), {
        block: "table",
        x,
        y: row,
        hp: Infinity,
        img: null,
        shade: this.groundShade(x, row),
      });
    const x = (left + 1.5) * T;
    const y = (row + 1) * T;
    // The level's own little cereal box stands in if the table picture is missing.
    const img = this.textures.exists(TABLE.key)
      ? this.add
          .image(x, y, TABLE.key, 0)
          .setOrigin(0.5, TABLE.feet / TABLE.h)
          .setScale(TABLE.scale)
      : this.tile("cereal").setOrigin(0.5, 1).setPosition(x, y);
    img.setDepth(y);
    const hint = this.tile("bang")
      .setTint(0xffe9a0)
      .setDepth(95000)
      .setPosition(x - 4, y - 52);
    this.light(x, y - 24, 0xffd95a, 0.45, 0.7);
    this.table = { x, y, img, hint, open: false };
  }
  /** Opens the box: the toy counts from now on, and the page takes over to show it. */
  private openBox(): void {
    const t = this.table;
    if (!t || t.open) return;
    t.open = true;
    t.hint.destroy();
    if (this.textures.exists(TABLE.key)) t.img.setFrame(TABLE.frames - 1);
    const toy = pickToy(this.p.toys);
    if (!toy) return;
    this.p.toys.push(toy.id);
    this.puff(t.x, t.y - 26, 14, toy.colour);
    this.nearTable = false;
    this.sendHud();
    this.pick.host.onToy(toy.id);
  }
  private has(toy: ToyId): boolean {
    return this.p.toys.includes(toy);
  }
  private toaster(x: number, y: number): Img {
    const img = this.tile("toaster").setOrigin(0.5, 1).setPosition(x, y).setDepth(y);
    this.add.image(x + 4, y, "shade").setDepth(-3);
    this.items.push({ kind: "toaster", x, y, open: false });
    return img;
  }

  /* ---- collision, on the ground plane only ---- */
  private solid(tx: number, ty: number): boolean {
    if (this.map.cells[ty]?.[tx] !== FLOOR) return true;
    const k = tileKey(tx, ty);
    return this.cover.has(k) || this.gateUp.has(k);
  }
  private solidAt(x: number, y: number): boolean {
    return this.solid(Math.floor(x / T), Math.floor(y / T));
  }
  /** Moves something, sliding along walls. False when it bumped into one. */
  private walk(o: Point, dx: number, dy: number, r: number): boolean {
    const hit = (x: number, y: number): boolean =>
      this.solidAt(x - r, y - r * 0.6) ||
      this.solidAt(x + r, y - r * 0.6) ||
      this.solidAt(x - r, y + r * 0.4) ||
      this.solidAt(x + r, y + r * 0.4);
    let free = true;
    if (!hit(o.x + dx, o.y)) o.x += dx;
    else free = false;
    if (!hit(o.x, o.y + dy)) o.y += dy;
    else free = false;
    return free;
  }
  private sees(a: Point, b: Point): boolean {
    const n = Math.ceil(dist(a, b) / 6);
    for (let i = 1; i < n; i++)
      if (this.solidAt(a.x + ((b.x - a.x) * i) / n, a.y + ((b.y - a.y) * i) / n)) return false;
    return true;
  }
  /** Counts steps outward from the player, so enemies can walk round cover. */
  private flow(r: Room): void {
    const first: Pair = [Math.floor(this.p.x / T), Math.floor(this.p.y / T)];
    const steps = new Map([[tileKey(...first), 0]]);
    const queue: Pair[] = [first];
    for (const [x, y] of queue) {
      const n = steps.get(tileKey(x, y)) ?? 0;
      for (const [X, Y] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ] as const) {
        const k = tileKey(X, Y);
        if (
          steps.has(k) ||
          X < r.x ||
          Y < r.y ||
          X >= r.x + r.w ||
          Y >= r.y + r.h ||
          this.solid(X, Y)
        )
          continue;
        steps.set(k, n + 1);
        queue.push([X, Y]);
      }
    }
    this.path = steps;
  }

  /* ---- rooms ---- */
  private roomAt(x: number, y: number, pad = 0): Room | undefined {
    return this.map.rooms.find(
      (r) =>
        x > r.x * T + pad &&
        y > r.y * T + pad &&
        x < (r.x + r.w) * T - pad &&
        y < (r.y + r.h) * T - pad,
    );
  }
  private gates(r: Room, up: boolean): void {
    for (const g of this.gateImgs.get(r) ?? []) {
      const k = tileKey(g.x, g.y);
      if (up) this.gateUp.add(k);
      else this.gateUp.delete(k);
      g.img
        .setFrame(up ? "gate.up" : "gate.down")
        .setOrigin(0, 1)
        .setDepth(up ? (g.y + 1) * T : -5);
      if (up) {
        g.img.scaleY = 0.3;
        this.tweens.add({ targets: g.img, scaleY: 1, duration: 170, ease: "Back.out" });
      }
      this.puff((g.x + 0.5) * T, (g.y + 0.8) * T, 2, 0x8d99a6);
    }
    this.shake(up ? 3 : 1.5);
    if (up) this.snd(110, 0.22, "sawtooth", 0.09, 45);
    else this.snd(240, 0.25, "triangle", 0.09, 520);
  }
  private lock(r: Room): void {
    r.state = "fight";
    r.wave = -1;
    this.room = r;
    this.gates(r, true);
    this.nextWave(r, 350);
  }
  private nextWave(r: Room, wait: number): void {
    r.wave++;
    r.spawning = true;
    const free: Pair[] = [];
    for (let y = r.y + 1; y < r.y + r.h - 1; y++)
      for (let x = r.x + 1; x < r.x + r.w - 1; x++)
        if (!this.solid(x, y) && dist({ x: (x + 0.5) * T, y: (y + 0.5) * T }, this.p) > 5 * T)
          free.push([x, y]);
    for (const kind of r.waves[r.wave] ?? []) {
      const spot = free.splice(Math.floor(Math.random() * free.length), 1)[0];
      if (!spot) continue;
      const x = (spot[0] + 0.5) * T;
      const y = spot[1] * T;
      const mark = this.tile("mark")
        .setPosition(x, y + 0.6 * T)
        .setDepth(-2)
        .setAlpha(0);
      const arrive = (): void => {
        mark.destroy();
        this.spawn(kind, x, y + 0.7 * T);
      };
      // A steady marker instead of a blinking one when the player prefers less motion.
      this.tweens.add(
        this.pick.reduced
          ? { targets: mark, alpha: 1, duration: 780, delay: wait, onComplete: arrive }
          : {
              targets: mark,
              alpha: { from: 0.2, to: 1 },
              duration: 130,
              yoyo: true,
              repeat: 2,
              delay: wait,
              onComplete: arrive,
            },
      );
    }
    this.time.delayedCall(wait + 900, () => {
      r.spawning = false;
    });
  }
  private clear(r: Room): void {
    r.state = "clear";
    this.room = null;
    this.gates(r, false);
    this.pick.host.onBanner("Clear!");
    for (const s of this.shots) if (!s.weapon) s.dead = true;
    [523, 659, 784].forEach((f, i) =>
      this.time.delayedCall(i * 90, () => this.snd(f, 0.16, "square", 0.05, f)),
    );
    // A toaster drops in near the middle, but not on top of the player.
    const middle = { x: (r.x + r.w / 2) * T, y: (r.y + r.h / 2) * T };
    let best = { off: Infinity, ...middle };
    for (let ty = r.y + 2; ty < r.y + r.h - 2; ty++)
      for (let tx = r.x + 2; tx < r.x + r.w - 2; tx++) {
        if (this.solid(tx, ty) || this.solid(tx + 1, ty)) continue;
        const at = { x: (tx + 1) * T, y: (ty + 0.9) * T };
        const off = dist(at, middle) + (dist(at, this.p) < 30 ? 99 : 0);
        if (off < best.off) best = { off, ...at };
      }
    const beam = this.add
      .rectangle(best.x, best.y, 16, 220, 0xe9d4ff, this.pick.reduced ? 0.35 : 0.95)
      .setOrigin(0.5, 1)
      .setDepth(95000);
    this.tweens.add({
      targets: beam,
      scaleX: 0,
      alpha: 0.2,
      duration: 520,
      ease: "Quad.in",
      onComplete: () => beam.destroy(),
    });
    const box = this.toaster(best.x, best.y).setScale(1.5, 0.4);
    this.tweens.add({ targets: box, scaleX: 1, scaleY: 1, duration: 260, ease: "Back.out" });
    this.puff(best.x, best.y, 12, 0xe9d4ff);
    if (this.map.rooms.every((q) => q.state === "clear")) this.openExit();
  }
  private openExit(): void {
    const e = this.map.rooms.find((q) => q.type === "exit");
    if (!e) return;
    const x = (e.x + e.w / 2) * T;
    const y = (e.y + e.h / 2) * T;
    this.portal = { x, y };
    this.light(x, y - 8, 0xb04dff, 0.9, 0.8);
    this.tile("cereal").setOrigin(0.5, 1).setPosition(x, y).setDepth(y);
    this.add.image(x + 3, y, "shade").setDepth(-3);
    this.pick.host.onTip("All clear! The way out is open: the purple room on your map.");
  }

  /* ---- small effects ---- */
  private fx(name: string, x: number, y: number, scale = 0.25): void {
    const frames = effectFrames(name);
    if (!frames[0]) return;
    this.effects.push({
      img: this.item(frames[0])
        .setPosition(x, y)
        .setScale(scale)
        .setDepth(y + 40),
      frames,
      t: 0,
    });
  }
  private dust(x: number, y: number): void {
    const d = this.add
      .image(x + rnd(-2, 2), y, "glow")
      .setTint(0xcbb79f)
      .setScale(0.05, 0.03)
      .setAlpha(0.5)
      .setDepth(y - 2);
    this.tweens.add({
      targets: d,
      scaleX: 0.16,
      scaleY: 0.09,
      y: y - 3,
      alpha: 0,
      duration: 300,
      onComplete: () => d.destroy(),
    });
  }
  private steam(x: number, y: number, n = 4): void {
    for (let i = 0; i < n; i++) {
      const c = this.add
        .image(x + rnd(-5, 5), y + rnd(-3, 3), "glow")
        .setTint(0xf3e6d8)
        .setScale(0.12)
        .setAlpha(0.8)
        .setDepth(y + 40);
      this.tweens.add({
        targets: c,
        y: y - rnd(14, 24),
        scale: rnd(0.3, 0.45),
        alpha: 0,
        duration: rnd(420, 640),
        onComplete: () => c.destroy(),
      });
    }
  }
  private puff(x: number, y: number, n: number, tint: number): void {
    for (let i = 0; i < n && this.bits.length < 160; i++) {
      const a = rnd(0, 6.28);
      const v = rnd(14, 70);
      this.bits.push({
        img: this.tile("px")
          .setTint(tint)
          .setPosition(x, y)
          .setScale(rnd(0.3, 0.8))
          .setDepth(y + 4),
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - 20,
        t: rnd(0.2, 0.5),
      });
    }
  }
  private num(x: number, y: number, text: string | number, tint: number, big = false): void {
    const c = this.add.container(x, y).setDepth(96000);
    [...String(text)].forEach((d, i) =>
      c.add(
        this.tile(`n${d}`)
          .setPosition(i * 4, 0)
          .setTint(tint),
      ),
    );
    if (big) c.setScale(1.5);
    this.tweens.add({
      targets: c,
      y: y - 13,
      alpha: { from: 1, to: 0 },
      ease: "Quad.in",
      duration: 620,
      onComplete: () => c.destroy(),
    });
  }
  /** One long pre-tiled strip, cropped to length, so a beam has no seams. */
  private ray(
    art: string,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    ms: number,
    glow: number,
    tall = 0.23,
    fade = false,
  ): void {
    const key = `ray:${art}`;
    const numbered = effectFrames(art);
    const frames = numbered.length ? numbered : [art];
    if (!this.textures.exists(key)) {
      const [, , w, h] = ITEM_FRAMES[frames[0] ?? art] ?? [0, 0, 64, 24];
      const copies = Math.ceil(1400 / w);
      const t = this.textures.createCanvas(key, w * copies, h * frames.length);
      if (!t) return;
      const picture = this.textures.get(ITEMS).getSourceImage() as
        HTMLImageElement | HTMLCanvasElement;
      frames.forEach((f, i) => {
        const [x, y] = ITEM_FRAMES[f] ?? [0, 0];
        for (let j = 0; j < copies; j++)
          t.getContext().drawImage(picture, x, y, w, h, j * w, i * h, w, h);
        t.add(`r${i}`, 0, 0, i * h, w * copies, h);
      });
      t.refresh();
      t.setFilter(Phaser.Textures.FilterMode.LINEAR);
    }
    const k = 0.2;
    const long = Math.hypot(x1 - x0, y1 - y0);
    const a = Math.atan2(y1 - y0, x1 - x0);
    const strip = this.add.image(x0, y0, key, `r${Math.floor(this.clock / 60) % frames.length}`);
    strip
      .setOrigin(0, 0.5)
      .setRotation(a)
      .setDepth(Math.max(y0, y1) + 30)
      .setScale(k, tall);
    strip.setCrop(0, 0, long / k, strip.height);
    const halo = this.add
      .image((x0 + x1) / 2, (y0 + y1) / 2, "glow")
      .setBlendMode("ADD")
      .setTint(glow)
      .setRotation(a);
    halo
      .setScale(long / 100 + 0.1, 0.22)
      .setAlpha(0.5)
      .setDepth(90001);
    const parts = [strip, halo];
    if (fade)
      this.tweens.add({ targets: parts, alpha: 0, scaleY: "*=.3", duration: ms, ease: "Quad.in" });
    this.rays.push({ parts, until: this.clock + ms });
  }

  /* ---- weapons ---- */
  private hold(slot: 0 | 1): void {
    const p = this.p;
    const w = p.slots[slot];
    if (!w) return;
    p.gun = slot;
    p.charge = p.slam = p.swing = null;
    p.shotAt = -1e9;
    p.heldAt = this.clock;
    this.gunImg.setFrame(`inhand/${w.id}_0`).setScale(GUN_SCALE * w.size);
  }
  private muzzle(w: Weapon, a: number): Pair {
    const k = GUN_SCALE * w.size;
    const x = (w.muzzle.x - w.grip.x) * k + w.out;
    const y = (w.muzzle.y - w.grip.y) * k * (Math.cos(a) < 0 ? -1 : 1);
    return [
      this.p.x + x * Math.cos(a) - y * Math.sin(a),
      this.p.y - HAND + x * Math.sin(a) + y * Math.cos(a),
    ];
  }
  private pull(now: number): void {
    const p = this.p;
    const w = this.weapon;
    if (!canAttack(p.energy, w)) {
      p.next = now + 350;
      this.pick.host.onTip("Out of energy. Pick up blue crystals.");
      const other = p.slots[this.otherSlot];
      if (other && canAttack(p.energy, other)) this.hold(this.otherSlot);
      return;
    }
    p.energy -= w.cost;
    const quick = this.has("faster") && w.kind !== "gun" ? TOY_RULES.fasterAttacks : 1;
    p.next = now + w.rate * quick;
    if (w.kind === "melee") {
      this.swing(w, now);
    } else if (w.kind === "slam") {
      p.slam = { w, t: now, hit: false };
      this.snd(240, 0.28, "triangle", 0.05, 520);
    } else if (w.chargeMs) {
      p.charge = { w, t: now };
      if (w.kind === "rail") this.snd(140, w.chargeMs / 1000, "sawtooth", 0.05, 900);
      else this.snd(200, w.chargeMs / 1000, "triangle", 0.04, 330);
    } else this.loose(w, now);
  }
  private loose(w: Weapon, now: number): void {
    const p = this.p;
    p.charge = null;
    p.shotAt = now;
    p.kick = w.kind === "rail" ? 6 : Math.min(5, 2 + w.damage * 0.18);
    this.shotSound(w.id);
    if (w.kind === "laser") this.laser(w, p.aim);
    else if (w.kind === "rail") this.rail(w, p.aim);
    else if (w.kind === "gun") this.volley(w, p.aim);
    if (w.smoke) this.time.delayedCall(140, () => this.steam(...this.muzzle(w, p.aim), 2));
    if (w.damage >= 11) this.shake(w.kind === "rail" ? 4 : 2);
  }
  private shotSound(id: WeaponId): void {
    if (id === "waffle_laser") this.snd(980, 0.09, "sawtooth");
    else if (id === "syrup_blaster") this.snd(220, 0.12, "triangle");
    else if (id === "cinnamon_bow") this.snd(720, 0.12, "triangle");
    else if (id === "cheese_railgun") this.snd(880, 0.3, "sawtooth");
    else if (id === "bacon_blaster") this.snd(430, 0.06, "square");
    else if (id === "espresso_blaster") this.snd(300, 0.1, "sawtooth");
  }
  private volley(w: GunWeapon, aim: number): void {
    const p = this.p;
    const a = aim + (rnd(-0.5, 0.5) * w.spread * Math.PI) / 180;
    let x = p.x + Math.cos(aim) * 9;
    let y = p.y + Math.sin(aim) * 7;
    if (this.solidAt(x, y)) ({ x, y } = p);
    // Toys show in the bullets: twice as many, faster, and glowing in the newest toy's colour.
    const speed = w.shot.speed * (this.has("faster") ? TOY_RULES.fasterShots : 1);
    const newest = p.toys[p.toys.length - 1];
    const glow = newest ? toyById(newest).colour : w.glow;
    for (const off of this.has("double") ? [-3.5, 3.5] : [0]) {
      const img = this.item(w.shot.art).setRotation(a).setScale(w.shot.scale);
      this.addShot(x - Math.sin(a) * off, y + Math.cos(a) * off, a, speed, img, glow, 0.32, {
        weapon: w,
        damage: w.damage,
        life: w.shot.life,
        pierce: w.shot.pierce,
      });
    }
  }
  private addShot(
    x: number,
    y: number,
    a: number,
    speed: number,
    img: Img,
    glow: number,
    size: number,
    rest: Pick<Shot, "weapon" | "damage" | "life" | "pierce">,
  ): void {
    img.setPosition(x, y - LIFT).setDepth(y + 6);
    const light = this.add
      .image(x, y - LIFT, "glow")
      .setBlendMode("ADD")
      .setTint(glow)
      .setScale(size)
      .setAlpha(0.7)
      .setDepth(90001);
    this.shots.push({
      x,
      y,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      img,
      light,
      dead: false,
      hit: new Set(),
      ...rest,
    });
  }
  /** Distance to the first wall in a direction, and which tile it is. */
  private wallAt(a: number, max: number): { d: number; tile: string | null } {
    for (let d = 6; d < max; d += 3) {
      const tx = Math.floor((this.p.x + Math.cos(a) * d) / T);
      const ty = Math.floor((this.p.y + Math.sin(a) * d) / T);
      if (this.solid(tx, ty)) return { d, tile: tileKey(tx, ty) };
    }
    return { d: max, tile: null };
  }
  /** Living enemies along a line from the hero, nearest first. */
  private inLine(a: number, reach: number, slack: number): Foe[] {
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    return this.foes
      .filter((f) => !f.dead)
      .map((f) => ({
        f,
        d: (f.x - this.p.x) * cx + (f.y - this.p.y) * cy,
        off: Math.abs((f.x - this.p.x) * cy - (f.y - this.p.y) * cx),
      }))
      .filter((q) => q.d > 0 && q.d < reach + 6 && q.off < q.f.rule.r + slack)
      .sort((p, q) => p.d - q.d)
      .map((q) => q.f);
  }
  private laser(w: LaserWeapon, a: number): void {
    const wall = this.wallAt(a, w.reach);
    const foe = this.inLine(a, wall.d, 4)[0];
    const x1 = foe ? foe.x : this.p.x + Math.cos(a) * wall.d;
    const y1 = (foe ? foe.y : this.p.y + Math.sin(a) * wall.d) - LIFT;
    const [mx, my] = this.muzzle(w, a);
    for (const off of this.has("double") ? [-3, 3] : [0]) {
      const ox = -Math.sin(a) * off;
      const oy = Math.cos(a) * off;
      this.ray("beam/waffle", mx + ox, my + oy, x1 + ox, y1 + oy, 95, w.glow, 0.24);
    }
    this.fx("fx/hit_spark", x1, y1, 0.2);
    if (foe) this.land(foe, w, Math.cos(a), Math.sin(a));
    else if (wall.tile) this.hitCover(wall.tile, this.force(w));
  }
  /** One discharge through every enemy in line, stopped only by a wall. */
  private rail(w: RailWeapon, a: number): void {
    const wall = this.wallAt(a, w.reach);
    const x1 = this.p.x + Math.cos(a) * wall.d;
    const y1 = this.p.y + Math.sin(a) * wall.d - LIFT;
    this.ray("beam/rail", ...this.muzzle(w, a), x1, y1, 200, w.glow, 0.34, true);
    this.fx("fx/explosion", x1, y1, 0.22);
    for (const f of this.inLine(a, wall.d, 7)) {
      this.fx("fx/hit_spark", f.x, f.y - LIFT, 0.26);
      this.land(f, w, Math.cos(a), Math.sin(a));
    }
    if (wall.tile) this.hitCover(wall.tile, this.force(w));
  }
  /** The spoon lands, milk splashes, and everyone in the splash is hit once. */
  private splash(w: SlamWeapon): void {
    const p = this.p;
    const R = w.slam.radius;
    const at = { x: p.x + Math.cos(p.aim) * w.slam.ahead, y: p.y + Math.sin(p.aim) * w.slam.ahead };
    this.fx("fx/milk", at.x, at.y - 9, R / 74);
    this.shake(4);
    this.snd(120, 0.3, "triangle", 0.12, 45);
    this.snd(900, 0.16, "sawtooth", 0.025, 200);
    this.puff(at.x, at.y - 3, 16, 0xffffff);
    const ring = this.add
      .ellipse(at.x, at.y, R * 2, R * 1.7)
      .setStrokeStyle(1.2, 0xffffff, 0.8)
      .setDepth(-2)
      .setScale(0.35);
    this.tweens.add({
      targets: ring,
      scale: 1,
      alpha: 0,
      duration: 260,
      onComplete: () => ring.destroy(),
    });
    for (const f of [...this.foes])
      if (!f.dead && dist(f, at) < R + f.rule.r && this.sees(p, f))
        this.land(f, w, f.x - p.x, f.y - p.y);
    for (const [k, c] of [...this.cover])
      if (c.img && dist({ x: (c.x + 0.5) * T, y: (c.y + 0.5) * T }, at) < R * 0.7)
        this.hitCover(k, this.force(w));
  }
  private swing(w: MeleeWeapon, now: number): void {
    const p = this.p;
    const R = w.melee.reach;
    const half = (w.melee.arcDeg * Math.PI) / 360;
    p.swing = { t: now, ms: Math.min(170, w.rate * 0.6), half, side: p.swing ? -p.swing.side : 1 };
    this.snd(300, 0.1, "triangle", 0.06, 120);
    const arc = this.tile("slash")
      .setPosition(p.x + Math.cos(p.aim) * 6, p.y - 8 + Math.sin(p.aim) * 6)
      .setRotation(p.aim)
      .setScale(R / 20)
      .setDepth(p.y + 12)
      .setTint(w.glow);
    this.tweens.add({
      targets: arc,
      alpha: 0,
      scale: R / 17,
      duration: 170,
      onComplete: () => arc.destroy(),
    });
    for (const f of [...this.foes]) {
      if (f.dead || !inSwing(p, p.aim, R, w.melee.arcDeg, f, f.rule.r + 4) || !this.sees(p, f))
        continue;
      this.fx("fx/hit_spark", f.x, f.y - LIFT, 0.2);
      this.land(f, w, f.x - p.x, f.y - p.y);
    }
    for (const b of this.shots) {
      if (b.weapon || !inSwing(p, p.aim, R, w.melee.arcDeg, b, 4)) continue;
      b.dead = true;
      this.puff(b.x, b.y - LIFT, 3, 0xffffff);
    }
    const cut = new Set<string>();
    for (let d = 6; d < R + 4; d += 5)
      for (const o of [-half * 0.6, 0, half * 0.6])
        cut.add(
          tileKey(
            Math.floor((p.x + Math.cos(p.aim + o) * d) / T),
            Math.floor((p.y + Math.sin(p.aim + o) * d) / T),
          ),
        );
    for (const k of cut) this.hitCover(k, this.force(w));
  }

  /* ---- what a hit does ---- */
  /** Damage of one attack. Weapons that fire no bullets get Double Bullets as double damage. */
  private force(w: Weapon): number {
    return w.damage * (this.has("double") && w.kind !== "gun" ? 2 : 1);
  }
  private land(f: Foe, w: Weapon, dx: number, dy: number): void {
    const damage = this.force(w);
    for (const h of w.onHit) {
      if (h.kind === "status") this.coat(f, h.status, h.durationMs);
      else this.bounce(f, h.range, h.targets, damage * h.damageMult, w.glow);
    }
    this.toyEffects(f, damage, dx, dy);
    if (w.steam) this.steam(f.x, f.y - 8);
    const look = damage >= 11 ? { color: 0xff9a3d, big: true } : {};
    this.hitFoe(f, damage, dx, dy, w.knockback / 200, look);
  }
  private bounce(f: Foe, range: number, count: number, damage: number, glow: number): void {
    for (const q of bounceTargets(f, this.foes, range, count, (a, b) => this.sees(a, b))) {
      this.ray("beam/chain", f.x, f.y - LIFT, q.x, q.y - LIFT, 130, glow);
      this.fx("fx/hit_spark", q.x, q.y - LIFT, 0.18);
      this.hitFoe(q, damage, q.x - f.x, q.y - f.y, 0.2, { color: 0xffa45a });
    }
  }
  /** Everything the cereal box toys add to a direct hit. Bounces and blasts never set off more of them. */
  private toyEffects(f: Foe, damage: number, dx: number, dy: number): void {
    const t = TOY_RULES;
    if (this.has("poison")) this.coat(f, "poisoned", t.poisonMs);
    if (this.has("syrup")) this.coat(f, "sticky", t.slowMs);
    if (this.has("milky")) this.coat(f, "blinded", t.blindMs);
    if (this.has("flaming") && Math.random() < t.flamingChance) this.coat(f, "burning", t.burnMs);
    if (this.has("ice") && Math.random() < t.iceChance) this.coat(f, "frozen", t.freezeMs);
    if (this.has("buttered") && Math.random() < t.butteredChance) {
      this.coat(f, "buttered", t.slipMs);
      const l = Math.hypot(dx, dy) || 1;
      f.vx += (dx / l) * 150;
      f.vy += (dy / l) * 150;
    }
    if (this.has("cereal")) {
      this.bounce(f, t.cerealRange, 1, damage * t.cerealDamage, toyById("cereal").colour);
      for (const c of [0xe4566e, 0xffb627, 0x4fc3a1, 0x5b8bff]) this.puff(f.x, f.y - LIFT, 1, c);
    }
    if (this.has("explosive")) {
      this.fx("fx/explosion", f.x, f.y - 6, t.explosiveRadius / 70);
      this.snd(110, 0.18, "sawtooth", 0.06, 40);
      for (const q of [...this.foes]) {
        if (q === f || q.dead || dist(q, f) >= t.explosiveRadius + q.rule.r) continue;
        this.hitFoe(q, damage * t.explosiveDamage, q.x - f.x, q.y - f.y, 1, { color: 0xff7a3d });
      }
    }
  }
  private coat(f: Foe, id: StatusId, ms: number): void {
    const old = f.st.get(id);
    f.st.delete(id); // newest last, so its colour shows
    f.st.set(id, {
      until: this.clock + ms,
      next: old ? old.next : this.clock + STATUSES[id].dotEveryMs,
    });
  }
  private hitFoe(
    f: Foe,
    n: number,
    dx: number,
    dy: number,
    push: number,
    look: HitLook = {},
  ): void {
    if (f.dead) return;
    f.hp -= n;
    f.flash = 70;
    const l = Math.hypot(dx, dy) || 1;
    f.vx += (dx / l) * 62 * push;
    f.vy += (dy / l) * 62 * push;
    f.pend += n;
    // Quick hits add up into one number instead of a cloud of them.
    if (look.big || this.clock > f.numAt) {
      this.num(
        f.x + rnd(-3, 3),
        f.y - 28,
        Math.max(1, Math.round(f.pend)),
        look.color ?? 0xffd95a,
        look.big,
      );
      f.pend = 0;
      f.numAt = this.clock + 130;
    }
    if (!look.quiet && this.clock > this.hitSoundT) {
      this.hitSoundT = this.clock + 45;
      this.snd(300, 0.05, "square", 0.03, 140);
    }
    if (f.hp <= 0) this.fell(f);
  }
  private fell(f: Foe): void {
    f.dead = true;
    this.defeated++;
    f.shade.destroy();
    f.overlay?.destroy();
    this.fallen.push({ foe: f, t: 0 });
    this.puff(f.x, f.y - 6, 7, 0xffa83a);
    this.snd(200, 0.16, "triangle", 0.07, 60);
    if (f.kind === "drone") this.shake(2);
    this.tile("puddle")
      .setPosition(f.x + rnd(-4, 4), f.y)
      .setDepth(-7)
      .setAlpha(0.7);
    this.drop(Math.random() < 0.6 ? "energy" : "coin", f.x, f.y);
    if (Math.random() < 0.5) this.drop("coin", f.x, f.y);
  }
  private hitCover(key: string, n: number): void {
    const b = this.cover.get(key);
    if (!b?.img || b.block === "lamp" || b.block === "table" || b.hp === Infinity) return;
    b.hp -= n;
    if (b.hp > 0) {
      this.tweens.add({ targets: b.img, x: b.img.x + 1.5, duration: 40, yoyo: true });
      return;
    }
    this.cover.delete(key);
    this.tweens.killTweensOf(b.img);
    b.img.destroy();
    b.shade?.destroy();
    const at = { x: (b.x + 0.5) * T, y: (b.y + 0.7) * T };
    this.puff(at.x, at.y - 6, 12, { C: 0xc98f4e, B: 0xe0701c, K: 0xffd95a, P: 0x65a845 }[b.block]);
    this.snd(130, 0.14, "sawtooth", 0.06, 50);
    if (Math.random() < 0.4) this.drop("energy", at.x, at.y);
    if (b.block === "B") this.burst(b, at);
  }
  /** A syrup barrel goes off, hurting everyone near and setting off its neighbours. */
  private burst(b: Cover, at: Point): void {
    this.shake(4);
    this.tile("puddle").setPosition(at.x, at.y).setScale(1.7).setDepth(-7);
    const l = this.light(at.x, at.y - 6, 0xff8a2a, this.pick.reduced ? 0.4 : 1, 0.9);
    this.tweens.add({
      targets: l,
      level: 0,
      duration: 320,
      onComplete: () => {
        this.glows = this.glows.filter((q) => q !== l);
        l.img.destroy();
      },
    });
    for (const f of [...this.foes])
      if (dist(f, at) < 2.4 * T) this.hitFoe(f, 10, f.x - at.x, f.y - at.y, 1);
    if (dist(this.p, at) < 1.7 * T) this.hurt(1);
    for (const [k, c] of this.cover)
      if (c.block === "B" && Math.hypot(c.x - b.x, c.y - b.y) < 2.2)
        this.time.delayedCall(110, () => this.hitCover(k, 9));
  }
  private hurt(n: number): void {
    const p = this.p;
    const now = this.clock;
    if (now < p.safe || this.over) return;
    p.safe = now + 750;
    p.hurtAt = now;
    Object.assign(p, takeHit(p.hp, p.armor, n));
    this.shake(1);
    this.num(p.x, p.y - 26, n, 0xff5468);
    this.snd(150, 0.18, "sawtooth", 0.09, 60);
    this.freeze = 50;
    if (p.hp > 0) return;
    this.over = true;
    p.deadAt = now;
    p.vx = p.vy = p.rollT = 0;
    this.freeze = 110;
    this.puff(p.x, p.y - 8, 12, 0xffd95a);
    this.time.delayedCall(1300, () => this.finish(false));
  }
  /** What the hero takes into the next level. */
  carryOn(): Carry {
    const p = this.p;
    return {
      level: this.level + 1,
      hp: p.hp,
      energy: p.energy,
      coins: p.coins,
      slots: [p.slots[0].id, p.slots[1]?.id ?? null],
      gun: p.gun,
      toys: [...p.toys],
      defeated: this.defeated,
      timeMs: Math.round(this.startMs + this.clock),
    };
  }
  private finish(won: boolean): void {
    const run = { won, level: this.level, coins: this.p.coins, defeated: this.defeated };
    this.sendHud();
    this.pick.host.onFinished({
      ...run,
      score: scoreRun(run),
      timeMs: Math.round(this.startMs + this.clock),
      heroId: this.p.def.id,
    });
  }

  /* ---- the player ---- */
  private target(): Foe | null {
    let best: Foe | null = null;
    let near = 11 * T;
    for (const f of this.foes) {
      const d = dist(f, this.p);
      if (d >= near || !this.sees(this.p, f)) continue;
      near = d;
      best = f;
    }
    return best;
  }
  private movePlayer(now: number, s: number): void {
    const p = this.p;
    const c = this.pick.controls;
    const go = c.move();
    const run = (SPEED * p.def.stats.speed) / 150;
    if (c.take("roll") && now > p.rollCd) {
      const a = Math.hypot(go.x, go.y) > 0.1 ? Math.atan2(go.y, go.x) : p.aim;
      p.rollT = now + 230;
      p.rollCd = now + 1500;
      p.safe = Math.max(p.safe, now + 280);
      p.rx = Math.cos(a) * 265;
      p.ry = Math.sin(a) * 265;
      this.puff(p.x, p.y, 7, 0xd9b98a);
      this.snd(260, 0.16, "triangle", 0.07, 620);
    }
    this.pickUpOrSwap(c.take("swap"));

    const rolling = now < p.rollT;
    const m = 1 - Math.exp(-s * 20);
    p.vx = rolling ? p.rx : p.vx + (go.x * run - p.vx) * m;
    p.vy = rolling ? p.ry : p.vy + (go.y * run - p.vy) * m;
    this.walk(p, p.vx * s, p.vy * s, 5);

    const t = this.target();
    if (c.mouse && !c.touch && !(this.weapon.autoTarget && t)) {
      const q = this.cameras.main.getWorldPoint(
        c.mouse.x * this.scale.width,
        c.mouse.y * this.scale.height,
      );
      p.aim = Math.atan2(q.y - (p.y - LIFT), q.x - p.x);
    } else if (t) p.aim = Math.atan2(t.y - p.y, t.x - p.x);
    else if (Math.hypot(p.vx, p.vy) > 12) p.aim = Math.atan2(p.vy, p.vx);

    if (c.firing && now > p.next && !rolling && !p.charge) this.pull(now);
    if (p.charge && now >= p.charge.t + (p.charge.w.chargeMs ?? 0)) this.loose(p.charge.w, now);
    if (p.slam) {
      const slam = p.slam;
      if (!slam.hit && now >= slam.t + slam.w.slam.hitAt) {
        slam.hit = true;
        this.splash(slam.w);
      }
      if (now >= slam.t + slam.w.slam.ms) p.slam = null;
    }
    // Energy trickles back when nearly empty, so nobody is ever left without an attack.
    if (p.energy < 30) {
      p.trickle += s * 4;
      if (p.trickle >= 1) {
        p.trickle--;
        p.energy++;
      }
    }
    if (now - p.hurtAt > 2600 && p.armor < p.def.stats.maxArmor && now > p.armorT) {
      p.armor++;
      p.armorT = now + 850;
    }
    if (rolling && now > p.ghostT) {
      p.ghostT = now + 40;
      if (!this.pick.reduced) this.puppet.ghost();
    }
    const r = this.roomAt(p.x, p.y);
    if (r) {
      r.seen = true;
      this.here = r;
      if (r.state === "idle" && this.roomAt(p.x, p.y, 14)) this.lock(r);
    }
    if (this.portal && dist(p, this.portal) < 16) this.win(now);
  }
  private win(now: number): void {
    const p = this.p;
    this.over = true;
    p.wonAt = now;
    p.vx = p.vy = 0;
    this.pick.host.onBanner(`Level ${this.level} done!`);
    [523, 659, 784, 1046].forEach((q, i) =>
      this.time.delayedCall(i * 110, () => this.snd(q, 0.22, "square", 0.05, q)),
    );
    this.time.delayedCall(1300, () => this.finish(true));
  }
  private pickUpOrSwap(asked: boolean): void {
    const p = this.p;
    this.nearTable = this.table !== null && !this.table.open && dist(p, this.table) < 34;
    if (asked && this.nearTable) {
      this.openBox();
      return;
    }
    const near =
      this.items.find((o): o is WeaponDrop => o.kind === "weapon" && dist(o, p) < 20) ?? null;
    if (near !== p.near) {
      p.near = near;
      if (near)
        this.pick.host.onTip(
          `${near.weapon.name}: ${this.pick.controls.touch ? "tap Take" : "press Q to take it"}`,
        );
    }
    if (!asked) return;
    if (near) {
      const slot = p.slots[1] ? p.gun : 1;
      const old = p.slots[slot];
      this.items = this.items.filter((o) => o !== near);
      near.img.destroy();
      near.light.destroy();
      p.near = null;
      p.slots[slot] = near.weapon;
      this.hold(slot);
      if (old) this.dropWeapon(old, p.x, p.y + 4);
      this.pick.host.onTip(near.weapon.name);
      this.snd(700, 0.1, "square", 0.06, 1100);
    } else if (p.slots[this.otherSlot]) {
      this.hold(this.otherSlot);
      this.pick.host.onTip(this.weapon.name);
      this.snd(600, 0.05, "triangle", 0.05, 800);
    }
  }
  /** Everything you see of the hero. Runs every frame, even after the fight is over. */
  private drawHero(now: number, s: number): void {
    const p = this.p;
    const w = this.weapon;
    const G = this.gunImg;
    const rolling = now < p.rollT;
    p.kick *= Math.exp(-s * 16);
    this.puppet.pose(p, now, s);
    // Just after a hit: blink, or simply fade a little when the player prefers less motion.
    const shielded = now < p.safe && !rolling && !this.over;
    this.puppet.c.setAlpha(
      shielded && (this.pick.reduced || Math.floor(now / 60) % 2)
        ? this.pick.reduced
          ? 0.7
          : 0.5
        : 1,
    );

    const busy = this.foes.length > 0 || p.charge !== null;
    const idle = !busy && !p.slam && now - Math.max(p.shotAt, p.next - w.rate) > 700;
    p.calm +=
      ((idle ? 1 : 0) - p.calm) * (1 - Math.exp(-s * (busy || now - p.shotAt < 200 ? 30 : 6)));
    const show = p.show ?? p.aim;
    p.show =
      show +
      angDiff(p.aim, show) * (1 - Math.exp(-s * (p.charge || now - p.shotAt < 200 ? 38 : 24)));

    if (Math.abs(Math.cos(p.show)) > 0.08)
      p.roll += (Math.sign(Math.cos(p.show)) - p.roll) * (1 - Math.exp(-s * 20));
    const face = p.roll;
    const staff = w.kind === "slam";
    let a = 0;
    let up = 0;
    if (staff) {
      if (p.slam) {
        const q = (now - p.slam.t) / w.slam.hitAt;
        up =
          q < 0.7
            ? (q / 0.7) * 9
            : q < 1
              ? 9 - ((q - 0.7) / 0.3) * 13
              : -4 * Math.max(0, 1 - (q - 1) * 2);
        a = face * 0.12 * Math.min(1, q);
      }
    } else {
      // Recoil tips the weapon up; a relaxed hero lets it hang and sway.
      const relaxed =
        Math.abs(Math.cos(p.show)) *
        p.calm *
        (0.3 + 0.07 * this.puppet.amp * Math.sin(this.puppet.ph * 2));
      a = p.show - face * p.kick * 0.035 + face * relaxed;
      if (p.swing && now < p.swing.t + p.swing.ms)
        a += p.swing.half * p.swing.side * (1 - (2 * (now - p.swing.t)) / p.swing.ms);
    }
    // The Milk Wizard's staff is already drawn in his hand, so it isn't drawn twice.
    G.setVisible(!rolling && !this.over && !(staff && p.def.id === "milk"));
    G.setFrame(`inhand/${w.id}_${weaponFrame(w, now, p.charge ? p.charge.t : null, p.shotAt)}`);
    G.setOrigin(w.grip.x / G.width, w.grip.y / G.height).setRotation(a);
    if (staff) G.setPosition(p.x + face * 10, p.y - 9 - up - this.puppet.rise * 0.6);
    else
      G.setPosition(
        p.x + Math.cos(p.show) * (3 + w.out - p.kick),
        p.y - HAND + Math.sin(p.show) * (2 + w.out - p.kick) - this.puppet.rise,
      );
    G.setDepth(p.y + (Math.sin(p.show) < -0.5 ? -1 : 1));
    const pop = Math.min(1, (now - p.heldAt) / 160);
    const k =
      GUN_SCALE * w.size * (pop < 1 ? 0.55 + 0.45 * pop + 0.25 * Math.sin(pop * Math.PI) : 1);
    // Turning from right to left rolls the weapon over instead of flipping it.
    G.setScale(k, staff ? k : k * Math.sign(p.roll || 1) * Math.max(0.45, Math.abs(p.roll)));
    this.puppet.arms(p, w, G, now, s);
    this.heroShade
      .setPosition(p.x + 2, p.y)
      .setScale(0.68 * (1 - Math.min(0.4, Math.max(0, this.puppet.hop) * 0.018)));
    this.heroRing.setPosition(p.x, p.y);
  }

  /* ---- enemies ---- */
  private spawn(kind: FoeKind, x: number, y: number): void {
    const rule = FOES[kind];
    const art = FOE_ART[kind];
    this.foes.push({
      kind,
      rule,
      art,
      x,
      y,
      hp: rule.hp * foeHealth(this.level),
      vx: 0,
      vy: 0,
      t: rnd(500, 1300),
      mode: "move",
      burst: 0,
      step: rnd(0, 9),
      flash: 0,
      side: Math.random() < 0.5 ? -1 : 1,
      st: new Map(),
      look: 0,
      atk: 999,
      dead: false,
      pend: 0,
      numAt: 0,
      overlay: null,
      img: this.add.image(x, y, foeKey(kind), 0).setOrigin(0.5, art.oy).setScale(rule.scale),
      shade: this.add.image(x, y, "shade").setScale(0.62).setDepth(-3).setVisible(!rule.fly),
    });
    this.puff(x, y, 6, 0xb9c3cf);
    this.snd(330, 0.09, "triangle", 0.04, 660);
  }
  private foeShot(f: Foe, aim: number, speed: number): void {
    const a = f.st.has("blinded") ? aim + rnd(-0.9, 0.9) : aim;
    this.addShot(
      f.x + Math.cos(a) * 9,
      f.y + Math.sin(a) * 7,
      a,
      speed,
      this.tile("shot.fed"),
      0xff3b52,
      0.26,
      { weapon: null, damage: 1, life: 4, pierce: 0 },
    );
  }
  private moveFoes(now: number, s: number): void {
    if (this.room && now > this.flowT) {
      this.flow(this.room);
      this.flowT = now + 240;
    }
    for (const f of [...this.foes]) {
      this.tickStatus(f, now);
      if (f.dead) continue;
      const go = this.think(f, s);
      const slow = [...f.st.keys()].reduce((n, id) => n * STATUSES[id].speedMult, 1);
      const speed = f.rule.speed * go.speed * slow;
      // Keep a little space between enemies.
      let { x: mx, y: my } = go;
      for (const o of this.foes) {
        const X = f.x - o.x;
        const Y = f.y - o.y;
        const q = X * X + Y * Y;
        if (o === f || o.dead || q >= 150 || q === 0) continue;
        mx += X / 26;
        my += Y / 26;
      }
      const slide = Math.exp(-s * 9);
      f.vx *= slide;
      f.vy *= slide;
      if (
        !this.walk(f, (mx * speed + f.vx) * s, (my * speed + f.vy) * s, f.rule.r) &&
        Math.random() < 0.06
      )
        f.side *= -1;
      this.drawFoe(f, now, s, mx, my);
    }
    this.foes = this.foes.filter((f) => !f.dead);
  }
  /** Frozen or slipping: it can't walk or shoot. */
  private stuck(f: Foe): boolean {
    return [...f.st.keys()].some((id) => STATUSES[id].stops);
  }
  private tickStatus(f: Foe, now: number): void {
    for (const [id, st] of f.st) {
      if (now > st.until) {
        f.st.delete(id);
        continue;
      }
      if (!STATUSES[id].dotDamage || now < st.next) continue;
      st.next += STATUSES[id].dotEveryMs;
      this.hitFoe(f, STATUSES[id].dotDamage, 0, 0, 0, { color: STATUSES[id].color, quiet: true });
      this.puff(f.x, f.y - 12, 2, STATUSES[id].color);
      if (f.dead) return;
    }
  }
  /** Decides where an enemy walks and when it shoots. Returns its direction and a speed factor. */
  private think(f: Foe, s: number): Point & { speed: number } {
    const p = this.p;
    const still = { x: 0, y: 0, speed: 1 };
    if (this.over || this.stuck(f)) return still;
    f.t -= s * 1000;
    const dx = p.x - f.x;
    const dy = p.y - f.y;
    const far = Math.hypot(dx, dy) || 1;
    const to = Math.atan2(dy, dx);
    const see = this.sees(f, p);
    const rest = (a: number, b: number): void => {
      f.mode = "move";
      f.t = rnd(a, b);
    };
    if (f.mode === "aim") {
      if (f.t > 0) return still;
      f.atk = 0;
      if (f.kind === "grunt") {
        this.foeShot(f, to, 105);
        this.snd(420, 0.08, "square", 0.03, 180);
        if (--f.burst > 0) f.t = 170;
        else rest(1100, 2000);
      } else if (f.kind === "shotgun") {
        for (let i = -2; i <= 2; i++) this.foeShot(f, to + i * 0.16, 118);
        this.snd(140, 0.16, "sawtooth", 0.06, 60);
        this.shake(0.6);
        f.vx -= Math.cos(to) * 60;
        f.vy -= Math.sin(to) * 60;
        rest(1300, 2100);
      } else {
        for (let i = 0; i < 8; i++) this.foeShot(f, (i * Math.PI) / 4 + f.step, 78);
        this.snd(520, 0.14, "triangle", 0.05, 200);
        rest(2000, 3000);
      }
      return still;
    }
    const wind = (ms: number): void => {
      f.mode = "aim";
      f.t = ms;
      f.atk = Infinity;
      const b = this.tile("bang")
        .setPosition(f.x, f.y - 32)
        .setDepth(96000);
      this.tweens.add({
        targets: b,
        y: b.y - 4,
        duration: 330,
        ease: "Back.out",
        onComplete: () => b.destroy(),
      });
    };
    const circle = { x: (-dy / far) * f.side * 0.8, y: (dx / far) * f.side * 0.8, speed: 1 };
    const ready = f.t <= 0 && see;
    if (f.kind === "grunt") {
      if (ready) {
        f.burst = Math.random() < 0.4 ? 3 : 1;
        wind(380);
      }
      if (!see || far > 110) return this.chase(f);
      return far < 58 ? { x: -dx / far, y: -dy / far, speed: 1 } : circle;
    }
    if (f.kind === "shotgun") {
      if (ready && far < 82) wind(460);
      return !see || far > 52 ? { ...this.chase(f), speed: 1.25 } : circle;
    }
    if (ready) wind(500);
    return far > 95 ? this.chase(f) : circle;
  }
  /** One step along the shortest way round cover to the player. */
  private chase(f: Foe): Point & { speed: number } {
    const x = Math.floor(f.x / T);
    const y = Math.floor(f.y / T);
    let steps = this.path.get(tileKey(x, y)) ?? 999;
    let to: Point = this.p;
    for (const [X, Y] of [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ] as const) {
      const n = this.path.get(tileKey(X, Y)) ?? 999;
      if (n >= steps) continue;
      steps = n;
      to = { x: (X + 0.5) * T, y: (Y + 0.6) * T };
    }
    const l = dist(to, f) || 1;
    return { x: (to.x - f.x) / l, y: (to.y - f.y) / l, speed: 1 };
  }
  private drawFoe(f: Foe, now: number, s: number, mx: number, my: number): void {
    const walking = Math.hypot(mx, my) > 0.15 || f.rule.fly;
    if (walking && !this.stuck(f)) f.step += s * f.rule.walk;
    f.flash -= s * 1000;
    f.atk += s * 1000;
    f.look =
      f.mode === "aim" || this.sees(f, this.p)
        ? dir8(Math.atan2(this.p.y - f.y, this.p.x - f.x))
        : dir8(Math.atan2(my, mx));
    const { run, attack } = f.art.anims;
    const pose = f.atk === Infinity ? 0 : f.atk < 90 ? 1 : f.atk < 230 ? 2 : null;
    const frame =
      pose !== null
        ? attack[0] + f.look * 3 + pose
        : run[0] + f.look * run[1] + (Math.floor(f.step) % run[1]);
    f.img
      .setFrame(frame)
      .setPosition(f.x, f.y + 2)
      .setDepth(f.y);
    const last = [...f.st.keys()].pop();
    // Slipping on butter: the enemy tips over and slides.
    f.img.setAngle(f.st.has("buttered") ? f.side * 70 : 0);
    if (f.flash > 0 && !this.pick.reduced) f.img.setTintFill(0xffffff);
    else if (last) f.img.setTint(STATUSES[last].tint);
    else f.img.clearTint();
    f.shade.setPosition(f.x + 2, f.y);
    const coat = [...f.st.keys()].map((id) => STATUSES[id].overlay).find((o) => o !== undefined);
    if (!coat) {
      f.overlay?.setVisible(false);
      return;
    }
    const picture = `${coat}_0${Math.floor(now / 130) % 4}`;
    f.overlay ??= this.item(picture).setScale(0.24);
    f.overlay
      .setFrame(picture)
      .setVisible(true)
      .setPosition(f.x, f.y + 1)
      .setDepth(f.y - 1);
  }

  /* ---- bullets, loot and the rest ---- */
  private moveShots(now: number, s: number): void {
    const p = this.p;
    for (const b of [...this.shots]) {
      b.life -= s;
      const steps = Math.max(2, Math.ceil((Math.hypot(b.vx, b.vy) * s) / 5));
      for (let i = 0; i < steps && !b.dead; i++) {
        const from = { x: b.x, y: b.y };
        b.x += (b.vx * s) / steps;
        b.y += (b.vy * s) / steps;
        const w = b.weapon;
        if (this.solidAt(b.x, b.y)) {
          b.dead = true;
          this.puff(b.x, b.y - LIFT, 4, w ? w.glow : 0xff5468);
          if (!w) continue;
          this.hitCover(tileKey(Math.floor(b.x / T), Math.floor(b.y / T)), b.damage);
          if (w.hitFx) this.fx(w.hitFx, from.x, from.y - LIFT, 0.2);
          if (w.steam) this.steam(from.x, from.y - LIFT);
        } else if (!w) {
          if (this.over || now <= p.safe || dist(b, p) >= 7.5) continue;
          b.dead = true;
          this.hurt(b.damage);
        } else {
          const f = this.foes.find((q) => !q.dead && !b.hit.has(q) && dist(b, q) < q.rule.r + 5);
          if (!f) continue;
          b.hit.add(f);
          this.fx(w.hitFx ?? "fx/hit_spark", b.x, b.y - LIFT, 0.22);
          this.land(f, w, b.vx, b.vy);
          if (b.pierce-- <= 0) b.dead = true;
        }
      }
      b.img.setPosition(b.x, b.y - LIFT).setDepth(b.y + 6);
      b.light.setPosition(b.x, b.y - LIFT);
    }
    this.shots = this.shots.filter((b) => {
      if (!b.dead && b.life > 0) return true;
      b.img.destroy();
      b.light.destroy();
      return false;
    });
  }
  private drop(kind: Pickup["kind"], x: number, y: number): void {
    const a = rnd(0, 6.28);
    const v = rnd(20, 60);
    this.items.push({
      kind,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      z: 4,
      vz: 90,
      age: 0,
      img: this.tile(kind),
    });
  }
  private dropWeapon(weapon: Weapon, x: number, y: number): void {
    const light = this.add
      .image(x, y - 5, "glow")
      .setBlendMode("ADD")
      .setTint(weapon.glow)
      .setScale(0.5)
      .setAlpha(0.6)
      .setDepth(-2);
    this.items.push({
      kind: "weapon",
      weapon,
      x,
      y,
      light,
      img: this.item(`inhand/${weapon.id}_0`)
        .setScale(GUN_SCALE * weapon.size)
        .setDepth(y),
    });
  }
  private openToaster(o: Toaster): void {
    o.open = true;
    this.snd(700, 0.1, "square", 0.06, 1200);
    for (const kind of [
      "coin",
      "coin",
      "coin",
      "coin",
      "energy",
      "energy",
      "energy",
      "energy",
      "heart",
    ] as const)
      this.drop(kind, o.x, o.y + 2);
    const pool = lootPool(this.p.slots.flatMap((w) => (w ? [w.id] : [])));
    const weapon = pool[Math.floor(Math.random() * pool.length)];
    if (weapon) this.dropWeapon(weapon, o.x, o.y + 16);
  }
  private moveItems(now: number, s: number): void {
    const p = this.p;
    const gone = new Set<Item>();
    for (const o of [...this.items]) {
      const d = dist(o, p) || 1;
      if (o.kind === "toaster") {
        if (!o.open && d < 20) this.openToaster(o);
        continue;
      }
      if (o.kind === "weapon") {
        o.img.setPosition(o.x, o.y - 5 + Math.sin(now / 260 + o.x) * 1.2);
        continue;
      }
      o.age += s;
      o.vz -= 330 * s;
      o.z = Math.max(0, o.z + o.vz * s);
      if (o.z === 0) o.vx = o.vy = o.vz = 0;
      if (o.age > 0.45 && d < 62) {
        o.x += ((p.x - o.x) / d) * 190 * s;
        o.y += ((p.y - o.y) / d) * 190 * s;
      } else if (o.z) this.walk(o, o.vx * s, o.vy * s, 2);
      if (o.age > 0.45 && d < 9) {
        gone.add(o);
        o.img.destroy();
        this.collect(o.kind);
        continue;
      }
      o.img.setPosition(o.x, o.y - 4 - o.z + (o.z ? 0 : Math.sin(now / 200 + o.x))).setDepth(o.y);
    }
    if (gone.size) this.items = this.items.filter((o) => !gone.has(o));
  }
  private collect(kind: Pickup["kind"]): void {
    const p = this.p;
    if (kind === "coin") {
      p.coins++;
      this.snd(900, 0.07, "square", 0.04, 1300);
    } else if (kind === "energy") {
      p.energy = Math.min(p.def.stats.maxEnergy, p.energy + 8);
      this.num(p.x - 4, p.y - 26, "+8", 0x5bd4ff);
      this.snd(620, 0.06, "triangle", 0.05, 900);
    } else {
      p.hp = Math.min(p.def.stats.maxHp, p.hp + 2);
      this.num(p.x - 4, p.y - 26, "+2", 0xff8a98);
    }
  }
  private tidy(now: number, s: number): void {
    this.bits = this.bits.filter((b) => {
      b.t -= s;
      b.vy += 150 * s;
      b.img.x += b.vx * s;
      b.img.y += b.vy * s;
      if (b.t > 0) return true;
      b.img.destroy();
      return false;
    });
    this.fallen = this.fallen.filter((q) => {
      q.t += s * 9;
      const [first, n] = q.foe.art.anims.death;
      q.foe.img
        .setAngle(0)
        .setFrame(first + q.foe.look * n + Math.min(n - 1, Math.floor(q.t)))
        .clearTint();
      if (q.t < n + 1) return true;
      q.foe.img.setTint(0x8a8494).setDepth(-4).setAlpha(0.85);
      return false;
    });
    this.rays = this.rays.filter((r) => {
      if (now < r.until) return true;
      this.tweens.killTweensOf(r.parts);
      for (const o of r.parts) o.destroy();
      return false;
    });
    this.effects = this.effects.filter((q) => {
      q.t += s * 16;
      const f = q.frames[Math.floor(q.t)];
      if (f) q.img.setFrame(f);
      else q.img.destroy();
      return f !== undefined;
    });
    for (const l of this.glows)
      l.img.setAlpha(
        l.level *
          (this.pick.reduced
            ? 1
            : 0.88 + 0.12 * Math.sin(now / 95 + l.phase) * Math.sin(now / 37 + l.phase * 2)),
      );
  }

  /* ---- frame ---- */
  override update(_time: number, raw: number): void {
    let dt = Math.min(raw, 40);
    if (this.freeze > 0) {
      this.freeze -= raw;
      dt *= 0.1;
    }
    this.clock += dt;
    const now = this.clock;
    const s = dt / 1000;
    if (!this.over) this.movePlayer(now, s);
    this.drawHero(now, s);
    this.moveFoes(now, s);
    this.moveShots(now, s);
    this.moveItems(now, s);
    this.tidy(now, s);
    const r = this.room;
    if (r && !r.spawning && !this.foes.length && !this.over) {
      if (r.wave + 1 < r.waves.length) this.nextWave(r, 150);
      else this.clear(r);
    }
    // The camera leads slightly towards the aim and eases after the player.
    const lead = this.foes.length ? 14 : 8;
    const ease = 1 - Math.exp(-s * 7.5);
    this.cam.x += (this.p.x + Math.cos(this.p.aim) * lead - this.cam.x) * ease;
    this.cam.y += (this.p.y - 8 + Math.sin(this.p.aim) * lead - this.cam.y) * ease;
    this.look();
    if (this.table && !this.table.open)
      this.table.hint.y = this.table.y - 52 + (this.pick.reduced ? 0 : Math.sin(now / 220) * 2);
    if (now > this.hudT) {
      this.hudT = now + 60;
      this.sendHud();
    }
  }

  private sendHud(): void {
    const p = this.p;
    const m = p.def.stats;
    const { rooms } = this.map;
    const byId = new Map(rooms.map((r) => [r.id, r]));
    const links = this.map.halls.flatMap((h) => {
      const a = byId.get(h.a);
      const b = byId.get(h.b);
      return a && b && (a.seen || b.seen) ? [{ a, b }] : [];
    });
    const known = new Set(links.flatMap((l) => [l.a, l.b]));
    const other = p.near ? p.near.weapon : p.slots[this.otherSlot];
    this.pick.host.onHud({
      hp: p.hp,
      maxHp: m.maxHp,
      armor: p.armor,
      maxArmor: m.maxArmor,
      energy: p.energy,
      maxEnergy: m.maxEnergy,
      coins: p.coins,
      rollReady: this.clock > p.rollCd,
      level: this.level,
      toys: [...p.toys],
      action: this.nearTable
        ? { kind: "open" }
        : other
          ? { kind: p.near ? "take" : "swap", weapon: other.id }
          : null,
      rooms: rooms
        .filter((r) => r.seen || known.has(r))
        .map((r) => ({ cell: r.cell, type: r.type, seen: r.seen, here: r === this.here })),
      links: links.map((l) => ({ a: l.a.cell, b: l.b.cell })),
    });
  }
}
