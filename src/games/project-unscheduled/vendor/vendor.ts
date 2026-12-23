/** The Dark Web Vendor on the map: warps in, lays out his items on mats, sells them, and leaves. */
import * as Phaser from "phaser";
import { ITEM_FRAMES, itemAnim, itemTex, UI_V2_ATLAS } from "../assetManifest";
import { rollWeapon } from "../combat/loot";
import type { Clock } from "../clock";
import type { Rng } from "../combat/rules";
import { blip, sfx } from "../combat/sound";
import { CHARACTER_SCALE, TILE, VENDOR } from "../config";
import type { Room } from "../dungeon/generator";
import { canvasBrush, paintShop } from "../dungeon/paint";
import type { HoverInfo } from "../events";
import type { LevelTheme } from "../levelTheme";
import type { MapDef } from "../levels";
import type { RunState } from "../run";
import { FONT } from "../scenes/ui";
import { getWeapon } from "../weapons";
import { buy, REFILL_TEXT, rollStock, VENDOR_SPRITE, vendorAnim, VendorSchedule, type StockItem } from "./stock";

interface Slot { item: StockItem; x: number; y: number; sold: boolean; mat: Phaser.GameObjects.Graphics; parts: Phaser.GameObjects.GameObject[]; tag: Phaser.GameObjects.Text }
/** His merchandise crate: a keycard opens it for one free weapon. */
interface Crate { x: number; y: number; sprite: Phaser.GameObjects.Sprite; opened: boolean }
interface Visit { roomId: number; sprite: Phaser.GameObjects.Sprite; slots: Slot[]; leftMs: number; leaving: boolean; crate: Crate; shop: Phaser.GameObjects.Image | null }

export interface VendorDeps {
  levelId: number;
  map: MapDef;
  /** Rooms he may appear in right now (cleared, doors open). */
  safeRooms(): Room[];
  /** Walkable cells of a room with nothing standing on them. */
  freeCells(room: Room): { x: number; y: number }[];
  /** True while a room's doors are shut on the player. */
  locked(): boolean;
  run(): RunState;
  /** Ids of the weapons the player holds. */
  held(): string[];
  /** Hands a bought weapon to the player. */
  giveWeapon(id: string): void;
  /** Lays a weapon on the floor (out of his crate). */
  dropWeapon(id: string, x: number, y: number): void;
  banner(text: string): void;
  /** Visual biome for the shop counter and pedestals. */
  theme?: LevelTheme;
  floatText(x: number, y: number, text: string, color: string): void;
  /** He arrived, left, sold something, or the item being stood on changed. */
  changed(): void;
}

const HOVER_RADIUS = 34;
const REFILL_ICON = { health: "icon/health_heart", energy: "icon/energy_crystal" } as const;

export class VendorSystem {
  /** The vendor and his crate while he is in (for drop shadows). */
  sprites(): Phaser.GameObjects.Sprite[] {
    return this.visit ? [this.visit.sprite, this.visit.crate.sprite] : [];
  }

  private visit: Visit | null = null;
  private hovered: Slot | null = null;
  private atCrate = false;
  private readonly schedule: VendorSchedule;

  constructor(private readonly scene: Phaser.Scene, private readonly deps: VendorDeps, private readonly clock: Clock, private readonly rng: Rng = Math.random) {
    const [min, max] = VENDOR.maxPerMap;
    this.schedule = new VendorSchedule({
      intervalMs: VENDOR.intervalMs, max: min + Math.floor(rng() * (max - min + 1)),
      chance: deps.map.vendorChance, guaranteed: deps.map.guaranteedVendor === true, guaranteedDelayMs: VENDOR.guaranteedDelayMs,
    }, rng);
  }

  /** Room he is standing in, for the minimap. */
  get roomId(): number | null {
    return this.visit && !this.visit.leaving ? this.visit.roomId : null;
  }

  /** The pop-up for the item being stood on. */
  hover(): HoverInfo | null {
    const item = this.hovered?.item;
    if (!item && this.atCrate && this.visit && !this.visit.crate.opened) {
      const keys = this.deps.run().keycards;
      return { name: "Vendor's crate", description: "A keycard opens it: one free weapon.", icon: ITEM_FRAMES.vendorCrate.iconClosed, tip: keys > 0 ? "E: open with a keycard" : "Needs a keycard" };
    }
    if (!item) return null;
    if (item.kind === "weapon") return { weaponId: item.weaponId, price: item.price, tip: "E: buy" };
    return { ...REFILL_TEXT[item.kind], icon: REFILL_ICON[item.kind], price: item.price, tip: "E: buy" };
  }

  update(deltaMs: number, px: number, py: number): void {
    const v = this.visit;
    if (this.schedule.tick(deltaMs, v !== null, !this.deps.locked())) this.appear();
    if (!v || v.leaving) return;
    v.leftMs -= deltaMs;
    if (v.leftMs <= 0) {
      this.leave();
      return;
    }
    const near = v.slots.find((s) => !s.sold && Phaser.Math.Distance.Between(px, py, s.x, s.y) <= HOVER_RADIUS) ?? null;
    const atCrate = !near && !v.crate.opened && Phaser.Math.Distance.Between(px, py, v.crate.x, v.crate.y) <= HOVER_RADIUS + 14;
    if (near !== this.hovered || atCrate !== this.atCrate) {
      this.hovered = near;
      this.atCrate = atCrate;
      this.deps.changed();
    }
  }

  /** E at the crate: a keycard pops it open and one free weapon comes out. */
  private openCrate(v: Visit): void {
    const run = this.deps.run();
    const { crate } = v;
    if (run.keycards <= 0) {
      this.deps.floatText(crate.x, crate.y - 70, "Needs a keycard", "#fca5a5");
      blip(this.scene, 180, 90);
      return;
    }
    run.keycards -= 1;
    crate.opened = true;
    this.atCrate = false;
    crate.sprite.play({ key: itemAnim(ITEM_FRAMES.vendorCrate.open), repeat: 0 });
    crate.sprite.setOrigin(0.5, 0.97);
    sfx(this.scene, "chest");
    const id = rollWeapon(this.rng, { level: this.deps.levelId, vendor: true, exclude: this.deps.held() });
    // The weapon comes out as the lid pops (the 4th frame of the animation).
    if (id) this.clock.after(300, () => this.deps.dropWeapon(id, crate.x, crate.y + 34));
    this.deps.changed();
  }

  /** E: buys the item being stood on. Returns false when the player is not standing on one. */
  tryBuy(): boolean {
    const v = this.visit, slot = this.hovered;
    if (v && !v.leaving && !slot && this.atCrate && !v.crate.opened) {
      this.openCrate(v);
      return true;
    }
    if (!v || !slot || slot.sold) return false;
    const result = buy(slot.item, this.deps.run());
    if (result !== "bought") {
      this.deps.floatText(slot.x, slot.y - 40, result === "poor" ? "Not enough coins" : slot.item.kind === "health" ? "Health is full" : "Energy is full", "#fca5a5");
      this.scene.tweens.add({ targets: slot.tag, x: slot.tag.x + 5, duration: 45, yoyo: true, repeat: 3 });
      blip(this.scene, 180, 90);
      return true;
    }
    slot.sold = true;
    for (const part of slot.parts) part.destroy();
    this.hovered = null;
    if (slot.item.kind === "weapon") this.deps.giveWeapon(slot.item.weaponId);
    // A two-note coin jingle, and the hand-over animation.
    sfx(this.scene, "coin");
    sfx(this.scene, "confirm");
    v.sprite.play(vendorAnim("trade_S")).chain(vendorAnim("idle_S"));
    // Sold out: he goes once the trade has played.
    if (v.slots.every((s) => s.sold)) this.clock.after(1300, () => this.leave());
    this.deps.changed();
    return true;
  }

  /** Warps him in at a safe spot with three items in front of him. Returns false when no room has space. */
  appear(): boolean {
    if (this.visit) return false;
    const spot = this.findSpot();
    if (!spot) return false;
    const x = (spot.x + 0.5) * TILE, y = (spot.y + 1) * TILE;
    this.puff(x, y - 40);
    const sprite = this.scene.add.sprite(x, y, VENDOR_SPRITE.key).setOrigin(0.5, VENDOR_SPRITE.originY).setScale(CHARACTER_SCALE).setDepth(y).setAlpha(0);
    sprite.play(vendorAnim("idle_S"));
    this.scene.tweens.add({ targets: sprite, alpha: 1, duration: 300, delay: 120 });
    // Never a weapon the player is already holding.
    const stock = rollStock(this.rng, this.deps.levelId, VENDOR.items, this.deps.held());
    const slots = stock.map((item, i) => this.layOut(item, x + (i - (stock.length - 1) / 2) * TILE, y + TILE * 0.55));
    const shop = this.dressShop(spot.roomId);
    // His merchandise crate stands beside him.
    const cx = x + TILE, cy = y - 4;
    const crateFrame = ITEM_FRAMES.vendorCrate.closed;
    const crateSprite = this.scene.add.sprite(cx, cy, itemTex(crateFrame), crateFrame).setOrigin(0.5, 0.97).setScale(0.5).setDepth(cy).setAlpha(0);
    this.scene.tweens.add({ targets: crateSprite, alpha: 1, duration: 300, delay: 120 });
    this.visit = { roomId: spot.roomId, sprite, slots, leftMs: VENDOR.stayMs, leaving: false, crate: { x: cx, y: cy, sprite: crateSprite, opened: false }, shop };
    this.deps.banner("Dark Web Vendor has appeared");
    this.deps.changed();
    return true;
  }

  /** A cell with the three cells below it free, in a random safe room. */
  private findSpot(): { x: number; y: number; roomId: number } | null {
    for (const room of Phaser.Utils.Array.Shuffle([...this.deps.safeRooms()])) {
      const cells = this.deps.freeCells(room);
      const free = new Set(cells.map((c) => `${c.x},${c.y}`));
      const fits = cells.filter((c) => [-1, 0, 1].every((dx) => free.has(`${c.x + dx},${c.y + 1}`) && free.has(`${c.x + dx},${c.y}`)));
      const cell = fits[Math.floor(this.rng() * fits.length)];
      if (cell) return { ...cell, roomId: room.id };
    }
    return null;
  }

  /** One item on its mat with a price tag. */
  private layOut(item: StockItem, x: number, y: number): Slot {
    const mat = this.scene.add.graphics({ x, y }).setDepth(-5);
    const glow = this.deps.theme?.shop.glow ?? 0xa78bfa;
    const pedestal = this.deps.theme?.shop.pedestal ?? 0x2e1065;
    mat.fillStyle(pedestal, 0.95).fillRoundedRect(-28, -18, 56, 40, 6).lineStyle(2, glow, 1).strokeRoundedRect(-28, -18, 56, 40, 6);
    mat.fillStyle(glow, 0.22).fillCircle(0, -4, 22);
    const frame = item.kind === "weapon" ? getWeapon(item.weaponId)?.sprite.icon ?? "icon/coin" : REFILL_ICON[item.kind];
    const icon = this.scene.add.image(x, y - 6, itemTex(frame), frame).setOrigin(0.5).setScale(0.36).setDepth(y);
    this.scene.tweens.add({ targets: icon, y: icon.y - 4, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
    const coin = this.scene.add.image(x - 14, y + 28, UI_V2_ATLAS, "hud_coins").setOrigin(0.5).setDisplaySize(22, 22).setDepth(y + 1);
    const tag = this.scene.add.text(x - 4, y + 28, String(item.price), { fontFamily: FONT, fontSize: "14px", fontStyle: "bold", color: "#fde68a", stroke: "#000000", strokeThickness: 4 }).setOrigin(0, 0.5).setDepth(y + 1);
    return { item, x, y, sold: false, mat, parts: [icon, coin, tag], tag };
  }

  private leave(): void {
    const v = this.visit;
    if (!v || v.leaving) return;
    v.leaving = true;
    this.hovered = null;
    this.atCrate = false;
    this.scene.tweens.add({ targets: v.crate.sprite, alpha: 0, duration: 250 });
    this.puff(v.sprite.x, v.sprite.y - 40);
    this.scene.tweens.add({
      targets: v.sprite, alpha: 0, duration: 250,
      onComplete: () => {
        v.sprite.destroy();
        v.crate.sprite.destroy();
        v.shop?.destroy();
        for (const s of v.slots) for (const part of [s.mat, ...s.parts]) part.destroy();
        this.visit = null;
        this.deps.changed();
      },
    });
    this.deps.changed();
  }

  /** Counter, shelves and warm lamps behind the vendor, painted from the current biome. */
  private dressShop(roomId: number): Phaser.GameObjects.Image | null {
    const theme = this.deps.theme;
    const room = this.deps.safeRooms().find((r) => r.id === roomId);
    if (!theme || !room) return null;
    const key = `biome.shop.${theme.id}.${room.id}`;
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const w = room.w * TILE, h = room.h * TILE;
    const canvas = this.scene.textures.createCanvas(key, w, h);
    if (!canvas) return null;
    const local = { ...room, x: 0, y: 0, cx: room.cx - room.x, cy: room.cy - room.y };
    paintShop(canvasBrush(canvas.context), theme, local);
    canvas.refresh();
    return this.scene.add.image(room.x * TILE, room.y * TILE, key).setOrigin(0).setDepth(-7).setAlpha(0.95);
  }

  /** A puff of purple smoke. */
  private puff(x: number, y: number): void {
    for (let i = 0; i < 10; i++) {
      const a = this.rng() * Math.PI * 2, d = 18 + this.rng() * 34;
      const c = this.scene.add.circle(x, y, 12 + this.rng() * 12, i % 2 ? 0x7c3aed : 0xc084fc, 0.75).setDepth(2e6);
      this.scene.tweens.add({ targets: c, x: x + Math.cos(a) * d, y: y + Math.sin(a) * d - 16, scale: 2, alpha: 0, duration: 450 + this.rng() * 250, ease: "Quad.easeOut", onComplete: () => c.destroy() });
    }
  }
}
