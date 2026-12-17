/** Things lying on the floor: coins, energy, hearts, the objective powders, and weapons. */
import * as Phaser from "phaser";
import { ITEM_FRAMES, itemAnim, ITEMS_ATLAS, itemTex } from "../assetManifest";
import type { Clock } from "../clock";
import { COIN_MAGNET_TILES, ITEM_SCALE, TILE } from "../config";
import type { RunState } from "../run";
import { getWeapon } from "../weapons";
import { applyPickup, type PickupKind } from "./pickups.rules";
import type { Rng } from "./rules";
import { sfx } from "./sound";

const COLLECT_RADIUS = 30;
const WEAPON_RADIUS = 44;
const MAGNET_SPEED = 520;
/** Fresh drops cannot be collected until they have landed. */
const LAND_MS = 260;

interface Pickup { kind: PickupKind; sprite: Phaser.GameObjects.Sprite; readyAt: number }
interface FloorWeapon { id: string; image: Phaser.GameObjects.Image; readyAt: number }

export class PickupSystem {
  private pickups: Pickup[] = [];
  private weapons: FloorWeapon[] = [];
  /** The floor weapon the player is standing on. */
  hovered: FloorWeapon | null = null;
  onCollect: (kind: PickupKind) => void = () => undefined;
  onHover: (weaponId: string | null) => void = () => undefined;

  constructor(private readonly scene: Phaser.Scene, private readonly clock: Clock, private readonly rng: Rng = Math.random) {}

  /** Drops a pickup at (x, y). scatter > 0 tosses it a little way in a random direction. */
  spawn(kind: PickupKind, x: number, y: number, scatter = 0): void {
    const sprite = this.scene.add.sprite(x, y, ITEMS_ATLAS, ITEM_FRAMES.pickups[kind]).setScale(ITEM_SCALE).setDepth(y);
    if (kind === "coin") sprite.play({ key: itemAnim(ITEM_FRAMES.anims.coinSpin), startFrame: Math.floor(this.rng() * 6) });
    this.pickups.push({ kind, sprite, readyAt: this.toss(sprite, scatter) });
  }

  /** Lays a weapon on the floor. */
  spawnWeapon(id: string, x: number, y: number, scatter = 0): void {
    const def = getWeapon(id);
    if (!def) return;
    const image = this.scene.add.image(x, y, itemTex(def.sprite.inhand), def.sprite.inhand).setScale(ITEM_SCALE * 1.15).setRotation(-0.35).setDepth(y);
    this.weapons.push({ id, image, readyAt: this.toss(image, scatter) });
  }

  /** Removes and returns the weapon being stood on (the caller hands it to the player). */
  takeHovered(): string | null {
    const w = this.hovered;
    if (!w) return null;
    this.weapons = this.weapons.filter((x) => x !== w);
    w.image.destroy();
    this.hovered = null;
    this.onHover(null);
    return w.id;
  }

  update(now: number, deltaMs: number, px: number, py: number, run: RunState): void {
    const magnet = COIN_MAGNET_TILES * TILE * run.mods.magnetMult;
    for (const p of [...this.pickups]) {
      if (now < p.readyAt) continue;
      const s = p.sprite;
      const dist = Phaser.Math.Distance.Between(px, py, s.x, s.y);
      if (p.kind === "coin" && dist <= magnet && dist > 1) {
        const step = Math.min(dist, (MAGNET_SPEED * deltaMs) / 1000);
        s.setPosition(s.x + ((px - s.x) / dist) * step, s.y + ((py - s.y) / dist) * step).setDepth(s.y);
      }
      if (dist > COLLECT_RADIUS || !applyPickup(p.kind, run, this.rng)) continue;
      this.pickups = this.pickups.filter((x) => x !== p);
      this.scene.tweens.add({ targets: s, y: s.y - 24, alpha: 0, duration: 160, onComplete: () => s.destroy() });
      if (p.kind === "coin") sfx(this.scene, "coin");
      this.onCollect(p.kind);
    }

    let nearest: FloorWeapon | null = null;
    let best = WEAPON_RADIUS;
    for (const w of this.weapons) {
      if (now < w.readyAt) continue;
      const d = Phaser.Math.Distance.Between(px, py, w.image.x, w.image.y);
      if (d <= best) { nearest = w; best = d; }
    }
    if (nearest !== this.hovered) {
      this.hovered?.image.clearTint();
      this.hovered = nearest;
      nearest?.image.setTint(0xfff3b0);
      this.onHover(nearest?.id ?? null);
    }
  }

  /** Tosses a fresh drop; returns the time it can first be collected. */
  private toss(obj: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image, scatter: number): number {
    if (scatter <= 0) return 0;
    const a = this.rng() * Math.PI * 2;
    const d = scatter * (0.4 + this.rng() * 0.6);
    const x = obj.x + Math.cos(a) * d, y = obj.y + Math.sin(a) * d;
    this.scene.tweens.add({ targets: obj, x, y, duration: LAND_MS, ease: "Quad.easeOut", onUpdate: () => obj.setDepth(obj.y) });
    return this.clock.now + LAND_MS;
  }
}
